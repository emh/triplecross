-- Previously assigned editions can still load their original board from puzzles.
CREATE VIEW eligible_daily_puzzles AS
SELECT id, size FROM puzzles
WHERE json_extract(board, '$.rulesVersion') = 2
  AND (SELECT COUNT(DISTINCT json_extract(clue.value, '$[0]'))
       FROM json_each(puzzles.board, '$.clues') AS clue) = 9;
