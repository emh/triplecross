CREATE TABLE visit_attribution (
    visitor_id TEXT NOT NULL,
    visit_id TEXT NOT NULL,
    source TEXT,
    medium TEXT,
    campaign TEXT,
    country TEXT,
    region TEXT,
    PRIMARY KEY (visitor_id, visit_id),
    FOREIGN KEY (visitor_id, visit_id) REFERENCES visits(visitor_id, visit_id)
);
