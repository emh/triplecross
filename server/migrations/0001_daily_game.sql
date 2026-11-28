CREATE TABLE puzzles (
    id TEXT PRIMARY KEY,
    size INTEGER NOT NULL CHECK (size IN (3, 4, 5)),
    board TEXT NOT NULL
);
CREATE INDEX puzzles_by_size ON puzzles(size, id);

CREATE TABLE daily_puzzles (
    day TEXT NOT NULL,
    size INTEGER NOT NULL,
    puzzle_id TEXT NOT NULL REFERENCES puzzles(id),
    PRIMARY KEY (day, size)
);

CREATE TABLE visitors (
    id TEXT PRIMARY KEY,
    first_seen TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE visits (
    visitor_id TEXT NOT NULL REFERENCES visitors(id),
    visit_id TEXT NOT NULL,
    page TEXT NOT NULL,
    referrer_host TEXT,
    visited_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (visitor_id, visit_id)
);
CREATE INDEX visits_by_date ON visits(visited_at);

CREATE TABLE games (
    visitor_id TEXT NOT NULL REFERENCES visitors(id),
    day TEXT NOT NULL,
    size INTEGER NOT NULL,
    state TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 0,
    moves INTEGER NOT NULL DEFAULT 0,
    hints INTEGER NOT NULL DEFAULT 0,
    elapsed_ms INTEGER NOT NULL DEFAULT 0,
    started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at TEXT,
    PRIMARY KEY (visitor_id, day, size),
    FOREIGN KEY (day, size) REFERENCES daily_puzzles(day, size)
);
CREATE INDEX games_by_start ON games(started_at, size);
CREATE INDEX games_by_completion ON games(completed_at, size) WHERE completed_at IS NOT NULL;
