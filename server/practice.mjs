export function practicePuzzleQuery(db, size, dailyId, visitor, previousPracticeId, fraction = Math.random()) {
  // Draw uniformly from the available slots. Each excluded slot shifts the
  // draw up one if we reach it after skipping the earlier exclusions.
  return db.prepare(`WITH excluded AS MATERIALIZED (
      SELECT slot, ROW_NUMBER() OVER (ORDER BY slot) - 1 AS earlier
      FROM puzzle_catalog INDEXED BY puzzle_catalog_by_id WHERE size=?1 AND puzzle_id IN (?2,
        (SELECT puzzle_id FROM practice_games WHERE visitor_id=?3 AND practice_id=?4 AND size=?1))
    ), pool AS (
      SELECT slot+1-(SELECT COUNT(*) FROM excluded) AS available
      FROM puzzle_catalog WHERE size=?1 ORDER BY slot DESC LIMIT 1
    ), draw AS (
      SELECT CAST(?5*available AS INTEGER) AS rank FROM pool WHERE available>0
    )
    SELECT p.id,p.board FROM puzzle_catalog c JOIN puzzles p ON p.id=c.puzzle_id
    WHERE c.size=?1 AND c.slot=(SELECT rank+(SELECT COUNT(*) FROM excluded WHERE slot-earlier<=rank) FROM draw)`)
    .bind(size, dailyId, visitor, previousPracticeId ?? null, fraction);
}
