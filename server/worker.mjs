import { addHint, attempt, completed, emptyGame, puzzleData, remove } from '../public/model.mjs';
import { assignedPuzzle } from './calendar.mjs';

const sizes = [2, 3, 4, 5];
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const gameKey = 'visitor_id=? AND day=? AND size=?';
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

function snapshot(row, puzzle) {
  const state = JSON.parse(row.state);
  return {
    mine: state.mine, hints: state.hints.map(slot => [slot, puzzle.answer[slot]]),
    moves: row.moves, elapsedMs: row.elapsed_ms, revision: row.revision, complete: !!row.completed_at
  };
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
    if (!uuid.test(data.id) || !['home', 'play'].includes(data.page)) return json({ error: 'Invalid visit.' }, 400);
    await db.prepare('INSERT OR IGNORE INTO visits (visitor_id,visit_id,page,referrer_host) VALUES (?,?,?,?)')
      .bind(visitor, data.id, data.page, referrerHost(data.referrer)).run();
    const { results } = await db.prepare('SELECT size, completed_at IS NOT NULL AS complete FROM games WHERE visitor_id=? AND day=?')
      .bind(visitor, today).all();
    return json({ day: today, games: results });
  }
  if (!sizes.includes(data.size)) return json({ error: 'Choose a valid puzzle size.' }, 400);
  const starting = path === '/api/start';
  const day = starting ? today : data.day;
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return json({ error: 'Invalid game date.' }, 400);
  const key = [visitor, day, data.size];
  const read = db.prepare('SELECT * FROM games WHERE ' + gameKey).bind(...key);
  if (starting) {
    const raw = await assignedPuzzle(db, day, data.size, env.CALENDAR_START);
    const puzzle = puzzleData(raw);
    await db.prepare('INSERT OR IGNORE INTO games (visitor_id,day,size,state) VALUES (?,?,?,?)')
      .bind(...key, JSON.stringify(emptyGame(puzzle))).run();
    return json({ day, board: { size: puzzle.size, ...(raw.gridSide ? { gridSide: raw.gridSide } : {}), rulesVersion: raw.rulesVersion, bank: raw.bank, clues: raw.clues }, game: snapshot(await read.first(), puzzle) });
  }
  const elapsed = data.elapsedMs;
  if (!Number.isSafeInteger(elapsed) || elapsed < 0) return json({ error: 'Invalid elapsed time.' }, 400);
  if (path === '/api/time') {
    await db.prepare('UPDATE games SET elapsed_ms=MAX(elapsed_ms,?) WHERE ' + gameKey + ' AND completed_at IS NULL')
      .bind(elapsed, ...key).run();
    return json({ ok: true });
  }
  const row = await read.first();
  if (!row) return json({ error: 'Game not found.' }, 404);
  const puzzle = puzzleData(await assignedPuzzle(db, day, data.size, env.CALENDAR_START));
  const current = () => json({ game: snapshot(row, puzzle), refreshed: true });
  if (row.completed_at || row.revision !== data.revision) return current();
  const state = JSON.parse(row.state);
  const slot = data.slot;
  const validSlot = Number.isInteger(slot) && slot >= 0 && slot < puzzle.given.length;
  let error;
  switch (data.action) {
    case 'place':
      error = attempt(puzzle, state, data.word, slot);
      break;
    case 'remove':
      if (!validSlot || !remove(puzzle, state, slot)) error = 'Choose a word you placed.';
      break;
    case 'hint':
      if (addHint(puzzle, state) === null) error = 'Remove a placed word to make room for a hint.';
      break;
    default: error = 'Unknown move.';
  }
  if (error) return json({ error }, 422);
  const won = completed(puzzle, state);
  const update = await db.prepare(`UPDATE games SET state=?, moves=?, hints=?, elapsed_ms=MAX(elapsed_ms,?),
    completed_at=CASE WHEN ? THEN CURRENT_TIMESTAMP END, revision=revision+1
    WHERE ${gameKey} AND revision=? AND completed_at IS NULL`)
    .bind(JSON.stringify(state), state.moves, state.hints.length, elapsed, Number(won), ...key, data.revision).run();
  return json({ game: snapshot(await read.first(), puzzle), refreshed: update.meta.changes === 0 });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!['/api/visit', '/api/start', '/api/action', '/api/time'].includes(url.pathname)) return json({ error: 'Not found.' }, 404);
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
