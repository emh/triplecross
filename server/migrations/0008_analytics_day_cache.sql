CREATE TABLE analytics_day_cache (
    kind TEXT NOT NULL,
    day TEXT NOT NULL,
    refreshed_at INTEGER NOT NULL,
    payload TEXT NOT NULL,
    PRIMARY KEY (kind, day)
) WITHOUT ROWID;
