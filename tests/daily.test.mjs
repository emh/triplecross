import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createTestHarness, unstable_splitSqlQuery } from 'wrangler';
import { assignedPuzzle, dailyIndex } from '../server/calendar.mjs';
import worker from '../server/worker.mjs';

test('the Pages origin can make authenticated cross-origin requests to the Worker', async () => {
  const origin = 'https://player.example';
  const response = await worker.fetch(new Request('https://api.example/api/start', {
    method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Headers': 'authorization,content-type' }
  }), { FRONTEND_ORIGIN: origin });
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
  assert.match(response.headers.get('Access-Control-Allow-Headers'), /authorization/i);
});

test('each size exhausts the library before repeating, including a two-year pack', () => {
  const start = '2026-11-27';
  for (const [size, count] of [[3, 32], [4, 6], [5, 731]]) {
    const indices = [];
    for (let i = 0; i <= count; i++) {
      const day = new Date(Date.parse(start) + i * 86400000).toISOString().slice(0, 10);
      indices.push(dailyIndex(day, size, count, start));
    }
    assert.equal(new Set(indices.slice(0, count)).size, count);
    assert.equal(indices[0], indices[count]);
    assert.notEqual(indices[count - 1], indices[count]);
  }
});

test('the daily API shares assignments, resumes play, and records retry-safe stats', async t => {
  const server = createTestHarness({ workers: [{ configPath: './wrangler.jsonc' }] });
  t.after(() => server.close());
  await server.listen();
  const { DB: db } = await server.getWorker().getEnv();
  async function migrate(file) {
    const schema = await readFile(new URL('../server/migrations/' + file, import.meta.url), 'utf8');
    for (const sql of unstable_splitSqlQuery(schema)) await db.prepare(sql).run();
  }
  for (const file of ['0001_daily_game.sql', '0002_grid_line_puzzles.sql', '0003_daily_puzzle_coverage.sql']) {
    await migrate(file);
  }
  const token = crypto.randomUUID(), other = crypto.randomUUID();
  const send = (path, data, key = token) => server.fetch('/api/' + path, {
    method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  const post = async (...args) => {
    const response = await send(...args);
    assert.equal(response.status, 200);
    return response.json();
  };
  for (const size of [3, 4, 5]) {
    const name = size === 3 ? 'puzzles' : 'puzzles-' + size;
    const pack = JSON.parse(await readFile(new URL('../prototype/dist/' + name + '.json', import.meta.url)));
    for (const [i, board] of pack.entries()) {
      await db.prepare('INSERT INTO puzzles VALUES (?,?,?)').bind(size + '-' + i, size, JSON.stringify(board)).run();
    }
  }
  const legacy = JSON.parse(await db.prepare("SELECT board FROM puzzles WHERE id='3-0'").first('board'));
  const uncovered = { ...legacy, clues: legacy.clues.filter(([box]) => box !== 8) };
  await db.prepare('INSERT INTO puzzles VALUES (?,?,?)').bind('uncovered', 3, JSON.stringify(uncovered)).run();
  assert.equal(await db.prepare("SELECT id FROM eligible_daily_puzzles WHERE id='uncovered'").first(), null);
  await db.prepare('INSERT INTO daily_puzzles VALUES (?,?,?)').bind('2026-01-02', 3, 'uncovered').run();
  delete legacy.rulesVersion;
  await db.prepare('INSERT INTO puzzles VALUES (?,?,?)').bind('legacy', 3, JSON.stringify(legacy)).run();
  await db.prepare('INSERT INTO daily_puzzles VALUES (?,?,?)').bind('2026-01-01', 3, 'legacy').run();
  await db.prepare('INSERT INTO daily_puzzles VALUES (?,?,?)').bind('2026-01-02', 4, '4-0').run();
  await db.prepare("INSERT INTO visitors(id) VALUES ('tester')").run();
  await db.prepare("INSERT INTO games(visitor_id,day,size,state) SELECT 'tester',day,size,'{}' FROM daily_puzzles").run();
  await migrate('0004_retire_testing_editions.sql');
  assert.deepEqual((await db.prepare('SELECT day,size,puzzle_id FROM daily_puzzles').all()).results,
    [{ day: '2026-01-02', size: 4, puzzle_id: '4-0' }]);
  assert.deepEqual((await db.prepare('SELECT day,size FROM games').all()).results, [{ day: '2026-01-02', size: 4 }]);
  for (const day of ['2026-01-01', '2026-01-02']) {
    const replacement = await assignedPuzzle(db, day, 3, '2026-01-01');
    assert.equal(replacement.rulesVersion, 2);
    assert.equal(new Set(replacement.clues.map(([box]) => box)).size, 9);
  }
  await db.prepare("DELETE FROM games WHERE visitor_id='tester'").run();
  const visit = { id: crypto.randomUUID(), page: 'home', referrer: 'https://example.org/private/search' };
  await Promise.all([post('visit', visit), post('visit', visit)]);
  assert.equal(await db.prepare('SELECT count(*) FROM visits').first('count(*)'), 1);
  assert.equal(await db.prepare('SELECT referrer_host FROM visits').first('referrer_host'), 'example.org');
  assert.equal(await db.prepare('SELECT count(*) FROM games').first('count(*)'), 0);

  const start = () => post('start', { size: 3 });
  const [a, b, c] = await Promise.all([start(), start(), post('start', { size: 3 }, other)]);
  assert.deepEqual(a, b);
  assert.deepEqual(a.board, c.board);
  assert.deepEqual(Object.keys(a.board).sort(), ['bank', 'clues', 'rulesVersion', 'size']);
  assert.equal(await db.prepare('SELECT count(*) FROM daily_puzzles WHERE day=?').bind(a.day).first('count(*)'), 1);
  assert.equal(a.board.rulesVersion, 2);
  assert.equal(new Set(a.board.clues.map(([box]) => box)).size, 9);
  const small = { day: a.day, size: 3 };
  const hint = { ...small, action: 'hint', revision: 0, elapsedMs: 700 };
  await Promise.all([post('action', hint), post('action', hint)]);
  let { game } = await start();
  assert.equal(game.hints.length, 1);
  assert.equal(game.revision, 1);
  assert.equal(game.moves, 0);
  assert.equal((await send('action', { ...hint, action: 'place', word: 'XXX', slot: 0, revision: 1 })).status, 422);
  assert.equal((await post('start', { size: 4 })).game.revision, 0);
  assert.equal((await post('start', { size: 5 })).game.revision, 0);
  assert.equal((await post('start', { size: 3 }, other)).game.revision, 0);
  const raw = JSON.parse(await db.prepare('SELECT board FROM puzzles JOIN daily_puzzles ON puzzle_id=id WHERE day=? AND daily_puzzles.size=3')
    .bind(a.day).first('board'));
  const fixed = new Set(raw.clues.map(([box, role]) => box * 6 + role));
  fixed.add(game.hints[0][0]);
  let placed = 0;
  for (const [box, rows] of raw.rows.entries()) {
    for (const [row, word] of rows.entries()) {
      const slot = box * 6 + row;
      if (fixed.has(slot) || game.complete) continue;
      ({ game } = await post('action', { ...small, action: 'place', word, slot, revision: game.revision, elapsedMs: 1000 + placed }));
      placed++;
    }
  }
  assert.equal(game.complete, true);
  assert.equal(game.moves, placed);
  await post('time', { ...small, elapsedMs: 90000 });
  assert.deepEqual((await start()).game, game);
  const { games } = await post('visit', visit);
  assert.equal(games.filter(round => round.complete).length, 1);
  const counts = await db.prepare('SELECT COUNT(*) AS starts, COUNT(completed_at) AS finishes, COUNT(DISTINCT visitor_id) AS players FROM games').first();
  assert.deepEqual(counts, { starts: 4, finishes: 1, players: 2 });
  // Catalog growth must never change a puzzle people have already started.
  await db.prepare('INSERT INTO puzzles VALUES (?,?,?)').bind('extra', 3, JSON.stringify(raw)).run();
  assert.deepEqual(await assignedPuzzle(db, a.day, 3, '2026-11-27'), raw);
  assert.equal((await server.fetch('/api/start', { method: 'OPTIONS', headers: { Origin: 'https://unrelated.example' } })).status, 403);
});
