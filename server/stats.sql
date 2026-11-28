SELECT date(visited_at) AS utc_day, COUNT(*) AS page_visits,
       COUNT(DISTINCT visitor_id) AS visitors,
       SUM(page='home') AS home_visits, SUM(page='play') AS play_visits
FROM visits GROUP BY utc_day ORDER BY utc_day DESC;

-- Keep starts and finishes on their actual UTC dates, including overnight games.
WITH events AS (
    SELECT date(started_at) AS utc_day, size, 1 AS starts, 0 AS finishes,
           NULL AS moves, NULL AS hints, NULL AS seconds
    FROM games
    UNION ALL
    SELECT date(completed_at), size, 0, 1, moves, hints, elapsed_ms / 1000.0
    FROM games WHERE completed_at IS NOT NULL
)
SELECT utc_day, size, SUM(starts) AS starts, SUM(finishes) AS completions,
       ROUND(AVG(moves), 1) AS avg_moves, ROUND(AVG(hints), 1) AS avg_hints,
       ROUND(AVG(seconds), 1) AS avg_active_seconds
FROM events GROUP BY utc_day, size ORDER BY utc_day DESC, size;
