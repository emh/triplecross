-- puzzles.size is the word length. Daily assignments and games use the edition
-- key instead, so Tiny (2) and Small (3) have independent calendars and saves.
DROP VIEW eligible_daily_puzzles;
CREATE VIEW eligible_daily_puzzles AS
SELECT id, CASE WHEN json_extract(board, '$.gridSide') = 2 THEN 2 ELSE size END AS size
FROM puzzles
WHERE json_extract(board, '$.rulesVersion') = 2
  AND (SELECT COUNT(DISTINCT json_extract(clue.value, '$[0]'))
       FROM json_each(puzzles.board, '$.clues') AS clue)
      = CASE WHEN json_extract(board, '$.gridSide') = 2 THEN 4 ELSE 9 END;
