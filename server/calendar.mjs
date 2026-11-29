const dayMs = 86400000;

export function dailyIndex(day, size, count, startDay) {
  if (!count) throw new Error('The puzzle library is empty for size ' + size);
  const offset = Math.floor((Date.parse(day) - Date.parse(startDay)) / dayMs);
  const position = ((offset % count) + count) % count;
  // The date indexes a seeded permutation. Even the last/first pair is distinct.
  let seed = 2166136261;
  for (const char of `triple-cross/v1/${startDay}/${size}`) {
    seed = Math.imul(seed ^ char.charCodeAt(0), 16777619) >>> 0;
  }
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((seed / 4294967296) * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order[position];
}

async function readAssignment(db, lookup, field, day, size, startDay) {
  let result = await lookup.first(field);
  if (!result) {
    const count = await db.prepare('SELECT MAX(slot)+1 AS n FROM puzzle_catalog WHERE size=?').bind(size).first('n');
    const index = dailyIndex(day, size, count, startDay);
    await db.prepare(`INSERT OR IGNORE INTO daily_puzzles (day,size,puzzle_id)
      SELECT ?,size,puzzle_id FROM puzzle_catalog WHERE size=? AND slot=?`).bind(day, size, index).run();
    result = await lookup.first(field);
  }
  return result;
}

export function assignedPuzzleId(db, day, size, startDay) {
  const lookup = db.prepare('SELECT puzzle_id FROM daily_puzzles WHERE day=? AND size=?').bind(day, size);
  return readAssignment(db, lookup, 'puzzle_id', day, size, startDay);
}

export async function assignedPuzzle(db, day, size, startDay) {
  const lookup = db.prepare('SELECT board FROM daily_puzzles d JOIN puzzles p ON p.id=d.puzzle_id WHERE d.day=? AND d.size=?')
    .bind(day, size);
  const board = await readAssignment(db, lookup, 'board', day, size, startDay);
  return { rulesVersion: 1, ...JSON.parse(board) };
}
