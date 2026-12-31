-- One row per day, kind of click and place, with a running total. Nothing about the visitor is stored.
CREATE TABLE IF NOT EXISTS clicks (
  day TEXT NOT NULL,            -- YYYY-MM-DD, Pacific time, the same day Apple uses in its sales reports
  what TEXT NOT NULL,           -- one of KINDS in lib.js
  place TEXT NOT NULL,          -- where on the site it was, one of PLACES in lib.js
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, what, place)
);
-- The days already reported, so a retry never sends the same report twice.
CREATE TABLE IF NOT EXISTS sent (day TEXT PRIMARY KEY, at TEXT NOT NULL);
