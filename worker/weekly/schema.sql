-- Weekly website report. Same database as the daily report (altitudealert-report), its own tables.
-- Totals only: no row stands for one visit or one visitor.
CREATE TABLE IF NOT EXISTS visits (
  day TEXT NOT NULL,            -- YYYY-MM-DD, Pacific time, the same day the clicks and Apple use
  path TEXT NOT NULL,           -- one of PAGES in lib.js, or "other"
  view TEXT NOT NULL,           -- phone or desktop
  name TEXT NOT NULL,           -- visits, robots, or one of DID in lib.js
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, path, view, name)
);
-- Clicks by tenth of the page, 0 = top, 9 = foot.
CREATE TABLE IF NOT EXISTS spots (day TEXT NOT NULL, path TEXT NOT NULL, y INTEGER NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, path, y));
-- The weeks already reported (their Monday), so a retry never sends the same report twice.
CREATE TABLE IF NOT EXISTS weekly_sent (week TEXT PRIMARY KEY, at TEXT NOT NULL);
