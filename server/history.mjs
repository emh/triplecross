import { dailyIndex } from './calendar.mjs';
import { puzzleNumber } from '../public/model.mjs';

const pageDays = 30;
const sizes = [2, 3, 4, 5];

function offsetDay(day, offset) {
  return new Date(Date.parse(day) + offset * 86400000).toISOString().slice(0, 10);
}

export function isArchiveDay(day, start, today) {
  return typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    day >= start && day <= today && Number.isFinite(Date.parse(day)) && offsetDay(day, 0) === day;
}

export async function historyPage(db, visitor, end, start, today) {
  const days = [];
  for (let day = end; day >= start && days.length < pageDays; day = offsetDay(day, -1)) days.push(day);
  const oldest = days.at(-1);
  const query = db.prepare(`SELECT d.day, d.size, json_extract(p.board,'$.bank') AS bank,
      g.elapsed_ms, g.hints, g.moves, g.completed_at
    FROM daily_puzzles d JOIN puzzles p ON p.id=d.puzzle_id
    LEFT JOIN games g ON g.day=d.day AND g.size=d.size AND g.visitor_id=?
    WHERE d.day BETWEEN ? AND ? ORDER BY d.day DESC,d.size`).bind(visitor, oldest, end);
  let { results } = await query.all();
  if (results.length < days.length * sizes.length) {
    // Pin previously unopened editions using the same ordered catalog as assignedPuzzle.
    const counts = await db.prepare(`SELECT value AS size,
      (SELECT MAX(slot)+1 FROM puzzle_catalog WHERE size=value) AS count FROM json_each(?)`)
      .bind(JSON.stringify(sizes)).all();
    const existing = new Set(results.map(row => row.day + '/' + row.size));
    const missing = [];
    for (const { size, count } of counts.results) {
      for (const day of days) {
        if (!existing.has(day + '/' + size)) {
          missing.push([day, size, dailyIndex(day, size, count, start)]);
        }
      }
    }
    await db.prepare(`INSERT OR IGNORE INTO daily_puzzles(day,size,puzzle_id)
      SELECT json_extract(value,'$[0]'),c.size,c.puzzle_id FROM json_each(?)
      JOIN puzzle_catalog c ON c.size=json_extract(value,'$[1]') AND c.slot=json_extract(value,'$[2]')`)
      .bind(JSON.stringify(missing)).run();
    ({ results } = await query.all());
  }
  return {
    entries: results.map(row => ({
      day: row.day, size: row.size, number: puzzleNumber(JSON.parse(row.bank)),
      game: row.moves === null ? null : { complete: !!row.completed_at, elapsedMs: row.elapsed_ms, moves: row.moves, hints: row.hints }
    })),
    older: oldest > start ? offsetDay(oldest, -1) : null,
    newer: end < today ? [offsetDay(end, pageDays), today].sort()[0] : null
  };
}
