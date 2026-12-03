import { applyMove, completed, emptyGame, moveHistoryStatus, puzzleData } from '../public/model.mjs';
import { assignedPuzzle, assignedPuzzleId } from './calendar.mjs';
import { practicePuzzleQuery } from './practice.mjs';
import { historyPage, isArchiveDay } from './history.mjs';

const sizes = [2, 3, 4, 5];
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const json = (value, status = 200) => Response.json(value, { status });

async function visitorId(token) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}

function referrerHost(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.hostname.slice(0, 253) : null;
  } catch { return null; }
}

const visitLabel = (value, limit = 100) => typeof value === 'string' ? value.trim().slice(0, limit) || null : null;

function snapshot(row, puzzle) {
  const state = JSON.parse(row.state);
  return {
    ...moveHistoryStatus(state),
    mine: state.mine, hints: state.hints.map(slot => [slot, puzzle.answer[slot]]),
    moves: row.moves, elapsedMs: row.elapsed_ms, revision: row.revision, complete: !!row.completed_at
  };
}

async function startPractice(db, key, today, startDay, previousPracticeId) {
  const [visitor, practiceId, size] = key;
  const savedBoard = db.prepare(`SELECT board FROM practice_games g JOIN puzzles p ON p.id=g.puzzle_id
    WHERE g.visitor_id=? AND g.practice_id=? AND g.size=?`).bind(...key);
  let board = await savedBoard.first('board');
  if (!board) {
    const dailyId = await assignedPuzzleId(db, today, size, startDay);
    const chosen = await practicePuzzleQuery(db, size, dailyId, visitor, previousPracticeId).first();
    if (!chosen) return null;
    const state = emptyGame(puzzleData(JSON.parse(chosen.board)));
    const inserted = await db.prepare(`INSERT OR IGNORE INTO practice_games (visitor_id,practice_id,size,puzzle_id,state)
      VALUES (?,?,?,?,?)`).bind(visitor, practiceId, size, chosen.id, JSON.stringify(state)).run();
    board = inserted.meta.changes ? chosen.board : await savedBoard.first('board');
  }
  return JSON.parse(board);
}

async function api(request, env, path) {
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  const token = request.headers.get('Authorization')?.replace(/^Bearer /, '');
  if (!uuid.test(token)) return json({ error: 'Missing browser credential.' }, 401);
  let data;
  try { data = await request.json(); } catch { return json({ error: 'Invalid JSON.' }, 400); }
  if (!data || typeof data !== 'object') return json({ error: 'Invalid request.' }, 400);
  const db = env.DB, visitor = await visitorId(token);
  const today = new Date().toISOString().slice(0, 10);
  if (path === '/api/visit' || path === '/api/start') {
    await db.prepare('INSERT OR IGNORE INTO visitors (id) VALUES (?)').bind(visitor).run();
  }
  if (path === '/api/visit') {
    if (!uuid.test(data.id) || !['home', 'play', 'history'].includes(data.page)) return json({ error: 'Invalid visit.' }, 400);
    const writes = [db.prepare('INSERT OR IGNORE INTO visits (visitor_id,visit_id,page,referrer_host) VALUES (?,?,?,?)')
      .bind(visitor, data.id, data.page, referrerHost(data.referrer))];
    const attribution = [visitLabel(data.source), visitLabel(data.medium), visitLabel(data.campaign),
      visitLabel(request.cf?.country, 2), visitLabel(request.cf?.region, 80)];
    if (attribution.some(Boolean)) writes.push(db.prepare(`INSERT OR IGNORE INTO visit_attribution
      (visitor_id,visit_id,source,medium,campaign,country,region) VALUES (?,?,?,?,?,?,?)`)
      .bind(visitor, data.id, ...attribution));
    await db.batch(writes);
    if (data.page === 'history') return json({ day: today });
    const { results } = await db.prepare('SELECT size, completed_at IS NOT NULL AS complete FROM games WHERE visitor_id=? AND day=?')
      .bind(visitor, today).all();
    if (data.page === 'home') {
      const previews = await Promise.all(sizes.map(async size => {
        const board = await assignedPuzzle(db, today, size, env.CALENDAR_START);
        return [size, { letters: board.rows[0].length, squares: board.gridSide ?? 3,
          clues: board.clues.map(([box, role]) => [box, role]) }];
      }));
      return json({ day: today, games: results, previews: Object.fromEntries(previews) });
    }
    return json({ day: today, games: results });
  }
  if (path === '/api/history') {
    const end = data.end ?? today;
    if (!isArchiveDay(end, env.CALENDAR_START, today)) return json({ error: 'Invalid history date.' }, 400);
    return json(await historyPage(db, visitor, end, env.CALENDAR_START, today));
  }
  if (!sizes.includes(data.size)) return json({ error: 'Choose a valid puzzle size.' }, 400);
  const starting = path === '/api/start';
  const practice = data.practiceId !== undefined;
  if (practice && !uuid.test(data.practiceId)) return json({ error: 'Invalid practice round.' }, 400);
  if (data.previousPracticeId !== undefined && !uuid.test(data.previousPracticeId)) return json({ error: 'Invalid previous practice round.' }, 400);
  const day = starting && (practice || data.day === undefined) ? today : data.day;
  if (!practice && !isArchiveDay(day, env.CALENDAR_START, today)) return json({ error: 'Invalid game date.' }, 400);
  const table = practice ? 'practice_games' : 'games';
  const gameKey = practice ? 'visitor_id=? AND practice_id=? AND size=?' : 'visitor_id=? AND day=? AND size=?';
  const key = [visitor, practice ? data.practiceId : day, data.size];
  const read = db.prepare(`SELECT * FROM ${table} WHERE ${gameKey}`).bind(...key);
  if (starting) {
    const raw = practice ? await startPractice(db, key, today, env.CALENDAR_START, data.previousPracticeId)
      : await assignedPuzzle(db, day, data.size, env.CALENDAR_START);
    if (!raw) return json({ error: 'No practice puzzles available.' }, 404);
    const puzzle = puzzleData(raw);
    if (!practice) {
      await db.prepare('INSERT OR IGNORE INTO games (visitor_id,day,size,state) VALUES (?,?,?,?)')
        .bind(...key, JSON.stringify(emptyGame(puzzle))).run();
    }
    return json({ day, board: { size: puzzle.size, ...(raw.gridSide ? { gridSide: raw.gridSide } : {}), rulesVersion: raw.rulesVersion, bank: raw.bank, clues: raw.clues }, game: snapshot(await read.first(), puzzle) });
  }
  const elapsed = data.elapsedMs;
  if (!Number.isSafeInteger(elapsed) || elapsed < 0) return json({ error: 'Invalid elapsed time.' }, 400);
  if (path === '/api/time') {
    await db.prepare(`UPDATE ${table} SET elapsed_ms=MAX(elapsed_ms,?) WHERE ${gameKey} AND completed_at IS NULL`)
      .bind(elapsed, ...key).run();
    return json({ ok: true });
  }
  const row = await read.first();
  if (!row) return json({ error: 'Game not found.' }, 404);
  const raw = practice ? JSON.parse(await db.prepare('SELECT board FROM puzzles WHERE id=?').bind(row.puzzle_id).first('board'))
    : await assignedPuzzle(db, day, data.size, env.CALENDAR_START);
  const puzzle = puzzleData(raw);
  const current = () => json({ game: snapshot(row, puzzle), refreshed: true });
  if (row.completed_at || row.revision !== data.revision) return current();
  const state = JSON.parse(row.state);
  const error = applyMove(puzzle, state, data);
  if (error) return json({ error }, 422);
  const won = completed(puzzle, state);
  const update = await db.prepare(`UPDATE ${table} SET state=?, moves=?, hints=?, elapsed_ms=MAX(elapsed_ms,?),
    completed_at=CASE WHEN ? THEN CURRENT_TIMESTAMP END, revision=revision+1
    WHERE ${gameKey} AND revision=? AND completed_at IS NULL`)
    .bind(JSON.stringify(state), state.moves, state.hints.length, elapsed, Number(won), ...key, data.revision).run();
  return json({ game: snapshot(await read.first(), puzzle), refreshed: update.meta.changes === 0 });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!['/api/visit', '/api/start', '/api/action', '/api/time', '/api/history'].includes(url.pathname)) return json({ error: 'Not found.' }, 404);
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin && origin !== env.FRONTEND_ORIGIN) return json({ error: 'Origin not allowed.' }, 403);
    const response = request.method === 'OPTIONS' ? new Response(null, { status: 204 }) : await api(request, env, url.pathname);
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('Vary', 'Origin');
    if (origin) {
      response.headers.set('Access-Control-Allow-Origin', origin);
      response.headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      response.headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    }
    return response;
  }
};
