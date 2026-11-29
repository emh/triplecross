-- Number eligible boards in the same content-ID order used by the daily calendar.
CREATE VIEW ranked_daily_puzzles AS
SELECT size, ROW_NUMBER() OVER (PARTITION BY size ORDER BY id) - 1 AS slot, id AS puzzle_id
FROM eligible_daily_puzzles;

CREATE TABLE puzzle_catalog (
    size INTEGER NOT NULL,
    slot INTEGER NOT NULL,
    puzzle_id TEXT NOT NULL REFERENCES puzzles(id),
    PRIMARY KEY (size, slot)
) WITHOUT ROWID;
CREATE INDEX puzzle_catalog_by_id ON puzzle_catalog(size, puzzle_id);

INSERT INTO puzzle_catalog SELECT size, slot, puzzle_id FROM ranked_daily_puzzles;
