ALTER TABLE users ADD COLUMN x_handle TEXT;

CREATE TABLE names (
  name TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  app TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL,
  handle TEXT,
  expires_at INTEGER,
  consent TEXT,
  status TEXT NOT NULL,
  tx TEXT,
  sent_at INTEGER,
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, app)
);

CREATE INDEX names_status ON names (status);
