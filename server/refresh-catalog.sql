INSERT INTO puzzle_catalog (size,slot,puzzle_id)
SELECT size,slot,puzzle_id FROM ranked_daily_puzzles WHERE true
ON CONFLICT(size,slot) DO UPDATE SET puzzle_id=excluded.puzzle_id
WHERE puzzle_catalog.puzzle_id != excluded.puzzle_id;
