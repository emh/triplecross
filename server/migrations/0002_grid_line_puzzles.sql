-- Retain previously assigned boards and their saved games. New draws use v2 only.
CREATE INDEX puzzles_grid_lines_by_size ON puzzles(size,id)
WHERE json_extract(board, '$.rulesVersion')=2;
