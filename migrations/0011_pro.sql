CREATE TABLE pro (
  user_id TEXT PRIMARY KEY,
  customer TEXT NOT NULL,
  subscription TEXT NOT NULL,
  status TEXT NOT NULL,
  period_end INTEGER,
  updated_at INTEGER NOT NULL
);

CREATE INDEX pro_subscription ON pro (subscription);
