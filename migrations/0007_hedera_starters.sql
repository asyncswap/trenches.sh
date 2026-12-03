CREATE TABLE hedera_starters (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  address TEXT NOT NULL UNIQUE,
  hbar REAL NOT NULL,
  at INTEGER NOT NULL,
  status TEXT,
  tx_id TEXT,
  error TEXT,
  sent_at INTEGER
);
CREATE INDEX hedera_starters_status ON hedera_starters (status, at);
