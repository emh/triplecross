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

export async function assignedPuzzle(db, day, size, startDay) {
  const lookup = db.prepare(
    'SELECT p.board FROM daily_puzzles d JOIN puzzles p ON p.id=d.puzzle_id WHERE d.day=? AND d.size=?'
  ).bind(day, size);
  let board = await lookup.first('board');
  if (!board) {
    const count = await db.prepare("SELECT COUNT(*) AS n FROM puzzles WHERE size=? AND json_extract(board, '$.rulesVersion')=2").bind(size).first('n');
    const index = dailyIndex(day, size, count, startDay);
    await db.prepare(`INSERT OR IGNORE INTO daily_puzzles (day,size,puzzle_id)
      SELECT ?,size,id FROM puzzles WHERE size=? AND json_extract(board, '$.rulesVersion')=2 ORDER BY id LIMIT 1 OFFSET ?`).bind(day, size, index).run();
    board = await lookup.first('board');
  }
  return { rulesVersion: 1, ...JSON.parse(board) };
}
