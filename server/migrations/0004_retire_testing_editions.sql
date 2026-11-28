-- Redraw prelaunch editions that use old rules or lack a starting word in a square.
DELETE FROM games
WHERE (day, size) IN (
    SELECT day, size FROM daily_puzzles
    WHERE puzzle_id NOT IN (SELECT id FROM eligible_daily_puzzles)
);

DELETE FROM daily_puzzles
WHERE puzzle_id NOT IN (SELECT id FROM eligible_daily_puzzles);
