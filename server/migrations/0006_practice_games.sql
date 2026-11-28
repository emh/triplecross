CREATE TABLE practice_games (
    visitor_id TEXT NOT NULL REFERENCES visitors(id),
    practice_id TEXT NOT NULL,
    size INTEGER NOT NULL,
    puzzle_id TEXT NOT NULL REFERENCES puzzles(id),
    state TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 0,
    moves INTEGER NOT NULL DEFAULT 0,
    hints INTEGER NOT NULL DEFAULT 0,
    elapsed_ms INTEGER NOT NULL DEFAULT 0,
    started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at TEXT,
    PRIMARY KEY (visitor_id, practice_id, size)
);
