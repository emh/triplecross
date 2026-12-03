import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createTestHarness, unstable_splitSqlQuery } from 'wrangler';
import { assignedPuzzle, dailyIndex } from '../server/calendar.mjs';
import { practicePuzzleQuery } from '../server/practice.mjs';
import worker from '../server/worker.mjs';
import { puzzleNumber } from '../public/model.mjs';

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
  for (const [size, count] of [[2, 750], [3, 32], [4, 6], [5, 731]]) {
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
  await migrate('0005_tiny_editions.sql');
  await migrate('0006_practice_games.sql');
  await migrate('0007_practice_activity_indexes.sql');
  await migrate('0008_analytics_day_cache.sql');
  const [tinyBoard] = JSON.parse(await readFile(new URL('../server/puzzles/puzzles-tiny.json', import.meta.url)));
  await db.prepare('INSERT INTO puzzles VALUES (?,?,?)').bind('tiny', 3, JSON.stringify(tinyBoard)).run();
  await migrate('0009_puzzle_catalog.sql');
  await migrate('0010_visit_attribution.sql');
  assert.deepEqual((await db.prepare('SELECT day,size,puzzle_id FROM daily_puzzles').all()).results,
    [{ day: '2026-01-02', size: 4, puzzle_id: '4-0' }]);
  assert.deepEqual((await db.prepare('SELECT day,size FROM games').all()).results, [{ day: '2026-01-02', size: 4 }]);
  for (const day of ['2026-01-01', '2026-01-02']) {
    const replacement = await assignedPuzzle(db, day, 3, '2026-01-01');
    assert.equal(replacement.rulesVersion, 2);
    assert.equal(new Set(replacement.clues.map(([box]) => box)).size, 9);
  }
  await db.prepare("DELETE FROM games WHERE visitor_id='tester'").run();
  const visit = { id: crypto.randomUUID(), page: 'home', referrer: 'https://example.org/private/search',
    source: ' roundup ', medium: 'directory', campaign: 'launch' };
  const [home, concurrentHome] = await Promise.all([post('visit', visit), post('visit', visit)]);
  assert.deepEqual(home.previews, concurrentHome.previews);
  for (const size of [2, 3, 4, 5]) {
    const board = await assignedPuzzle(db, home.day, size, '2026-11-27');
    assert.deepEqual(home.previews[size], { letters: board.rows[0].length, squares: board.gridSide ?? 3,
      clues: board.clues.map(([box, role]) => [box, role]) });
  }
  assert.equal(await db.prepare('SELECT count(*) FROM visits').first('count(*)'), 1);
  assert.equal(await db.prepare('SELECT referrer_host FROM visits').first('referrer_host'), 'example.org');
  assert.deepEqual((await db.prepare('SELECT source,medium,campaign FROM visit_attribution').all()).results,
    [{ source: 'roundup', medium: 'directory', campaign: 'launch' }]);
  assert.equal(await db.prepare('SELECT count(*) FROM games').first('count(*)'), 0);

  const start = () => post('start', { size: 3 });
  const [a, b, c] = await Promise.all([start(), start(), post('start', { size: 3 }, other)]);
  assert.deepEqual(a, b);
  assert.deepEqual(a.board, c.board);
  assert.deepEqual(Object.keys(a.board).sort(), ['bank', 'clues', 'rulesVersion', 'size']);
  assert.equal(await db.prepare('SELECT count(*) FROM daily_puzzles WHERE day=?').bind(a.day).first('count(*)'), 4);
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
      if (placed === 0) {
        assert.equal(game.canUndo, true);
        const undo = { ...small, action: 'undo', revision: game.revision, elapsedMs: 1000 };
        await Promise.all([post('action', undo), post('action', undo)]);
        ({ game } = await start());
        assert.equal(game.mine[slot], null);
        assert.equal(game.canUndo, false);
        assert.equal(game.canRedo, true);
        ({ game } = await post('action', { ...undo, action: 'redo', revision: game.revision }));
        assert.equal(game.mine[slot], word);
        assert.equal(game.canRedo, false);
      }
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
  const tiny = await post('start', { size: 2 });
  assert.equal(tiny.board.gridSide, 2);
  assert.equal(tiny.board.size, 3);
  assert.equal(tiny.game.mine.length, 24);
  assert.deepEqual(tiny.board, (await post('start', { size: 2 }, other)).board);
  const round = { day: tiny.day, size: 2 };
  const tinyFixed = new Set(tiny.board.clues.map(([box, role]) => box * 6 + role));
  const column = tiny.game.mine.findIndex((_, slot) => slot % 6 >= 3 && !tinyFixed.has(slot));
  let tinyGame = (await post('action', { ...round, action: 'hint', slot: column, revision: 0, elapsedMs: 500 })).game;
  assert.equal(tinyGame.hints[0][0], column);
  assert.equal((await send('action', { ...round, action: 'hint', slot: column, revision: 1, elapsedMs: 500 })).status, 422);
  tinyFixed.add(column);
  for (const [box, rows] of tinyBoard.rows.entries()) {
    for (const [row, word] of rows.entries()) {
      const slot = box * 6 + row;
      if (tinyFixed.has(slot) || tinyGame.complete) continue;
      tinyGame = (await post('action', { ...round, action: 'place', slot, word, revision: tinyGame.revision, elapsedMs: 1000 })).game;
    }
  }
  assert(tinyGame.complete);
  assert.deepEqual((await post('start', { size: 2 })).game, tinyGame);
  assert.deepEqual((await start()).game, game);
  assert((await post('visit', visit)).games.some(g => g.size === 2 && g.complete));
  const practice = { size: 3, practiceId: crypto.randomUUID() };
  // Tiny has a single catalog entry, already used by today's edition.
  assert.equal((await send('start', { ...practice, size: 2 })).status, 404);
  const [first, retry] = await Promise.all([post('start', practice), post('start', practice)]);
  assert.deepEqual(first, retry);
  assert.notDeepEqual(first.board.bank, a.board.bank);
  assert.equal((await send('action', { ...practice, action: 'hint', revision: 0, elapsedMs: 100 }, other)).status, 404);
  const fixedPractice = new Set(first.board.clues.map(([box, role]) => box * 6 + role));
  const rowSlot = first.game.mine.findIndex((_, slot) => slot % 6 < 3 && !fixedPractice.has(slot));
  const practiceGame = (await post('action', { ...practice, action: 'hint', slot: rowSlot, revision: 0, elapsedMs: 100 })).game;
  assert.deepEqual(practiceGame.hints.map(([slot]) => slot), [rowSlot]);
  await post('time', { ...practice, elapsedMs: 1234 });
  assert.deepEqual((await post('start', practice)).game, { ...practiceGame, elapsedMs: 1234 });
  const nextPractice = await post('start', { size: 3, practiceId: crypto.randomUUID(), previousPracticeId: practice.practiceId });
  assert.equal(nextPractice.game.revision, 0);
  assert.notDeepEqual(nextPractice.board.bank, first.board.bank);
  assert.notDeepEqual(nextPractice.board.bank, a.board.bank);
  assert.deepEqual((await start()).game, game);
  assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM practice_games').first('n'), 2);
  // A multi-page archive includes days without prior assignments and never starts games by listing them.
  const shifted = offset => new Date(Date.parse(a.day) + offset * 86400000).toISOString().slice(0, 10);
  const archiveEnv = { DB: db, CALENDAR_START: shifted(-34) };
  async function archiveCall(path, data, key = token) {
    return worker.fetch(new Request('https://api.example/api/' + path, {
      method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: JSON.stringify(data)
    }), archiveEnv);
  }
  const startsBefore = await db.prepare('SELECT COUNT(*) FROM games').first('COUNT(*)');
  const history = await (await archiveCall('history', {})).json();
  assert.equal(history.entries.length, 30 * 4);
  assert.equal(history.newer, null);
  assert.equal(history.older, shifted(-30));
  assert.deepEqual(history.entries.slice(0, 4).map(e => [e.day, e.size]), [2,3,4,5].map(size => [a.day, size]));
  assert.deepEqual(history.entries[1], {
    day: a.day, size: 3, number: puzzleNumber(a.board.bank),
    game: { complete: true, moves: game.moves, hints: game.hints.length, elapsedMs: game.elapsedMs }
  });
  const previous = await (await archiveCall('history', { end: history.older }, other)).json();
  assert.equal(previous.entries.length, 5 * 4);
  assert.equal(previous.entries.at(-1).day, archiveEnv.CALENDAR_START);
  assert.equal(previous.older, null);
  assert.equal(previous.newer, a.day);
  assert.ok(previous.entries.every(e => !e.game));
  const personal = await (await archiveCall('history', {}, other)).json();
  assert.equal(personal.entries[1].game.complete, false);
  assert.equal(await db.prepare('SELECT COUNT(*) FROM games').first('COUNT(*)'), startsBefore);
  const past = previous.entries[1];
  const pastRound = { day: past.day, size: past.size };
  const opened = await (await archiveCall('start', pastRound)).json();
  assert.equal(opened.day, past.day);
  assert.equal(puzzleNumber(opened.board.bank), past.number);
  const action = await archiveCall('action', { ...pastRound, action: 'hint', revision: 0, elapsedMs: 3210 });
  assert.equal(action.status, 200);
  const updated = await (await archiveCall('history', { end: history.older })).json();
  assert.deepEqual(updated.entries[1].game, { complete: false, elapsedMs: 3210, moves: 0, hints: 1 });
  assert.deepEqual((await start()).game, game);
  for (const day of [shifted(1), shifted(-35), 'invalid']) {
    assert.equal((await archiveCall('start', { size: 2, day })).status, 400);
    assert.equal((await archiveCall('history', { end: day })).status, 400);
  }
  // Catalog growth must never change a puzzle people have already started.
  await db.prepare('INSERT INTO puzzles VALUES (?,?,?)').bind('extra', 3, JSON.stringify(raw)).run();
  assert.deepEqual(await assignedPuzzle(db, a.day, 3, '2026-11-27'), raw);
  assert.equal((await server.fetch('/api/start', { method: 'OPTIONS', headers: { Origin: 'https://unrelated.example' } })).status, 403);

  await t.test('practice draws skip both exclusions by index after a library import', async () => {
    const pack = await readFile(new URL('../server/puzzles/puzzles.json', import.meta.url), 'utf8');
    await db.prepare("INSERT INTO puzzles SELECT 'pack-' || key,3,value FROM json_each(?)").bind(pack).run();
    const refresh = db.prepare(await readFile(new URL('../server/refresh-catalog.sql', import.meta.url), 'utf8'));
    await refresh.run();
    assert.equal((await refresh.run()).meta.changes, 0);
    const ids = (await db.prepare('SELECT id FROM eligible_daily_puzzles WHERE size=3 ORDER BY id').all()).results.map(row => row.id);
    assert.ok(ids.length >= 750);
    const previous = ids[300];
    await db.prepare("INSERT INTO practice_games(visitor_id,practice_id,size,puzzle_id,state) VALUES ('tester','previous',3,?,'{}')")
      .bind(previous).run();
    // Exercise separate, adjacent and coincident exclusions, plus both ends of the catalog.
    for (const daily of [ids[0], ids[299], previous, ids.at(-1)]) {
      const available = ids.filter(id => id !== daily && id !== previous);
      for (const rank of [0, 298, 299, 300, available.length - 1]) {
        const { results, meta } = await practicePuzzleQuery(db, 3, daily, 'tester', 'previous', (rank + 0.5) / available.length).all();
        assert.equal(results[0].id, available[rank]);
        assert.ok(meta.rows_read < 40, `Practice selection read ${meta.rows_read} rows`);
      }
    }
  });
});
