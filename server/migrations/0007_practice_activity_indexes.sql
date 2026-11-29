CREATE INDEX practice_games_by_start ON practice_games(started_at, size);
CREATE INDEX practice_games_by_completion ON practice_games(completed_at, size) WHERE completed_at IS NOT NULL;
