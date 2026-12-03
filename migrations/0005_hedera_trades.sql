CREATE TABLE hedera_trades (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES agents(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  token_id TEXT NOT NULL,
  symbol TEXT NOT NULL,
  fee INTEGER NOT NULL,
  hbar REAL NOT NULL,
  reason TEXT NOT NULL,
  at INTEGER NOT NULL,
  answer TEXT,
  answered_at INTEGER,
  status TEXT,
  tx_id TEXT,
  received TEXT,
  error TEXT,
  topic_seq INTEGER
);
CREATE INDEX hedera_trades_user ON hedera_trades (user_id, at);
CREATE INDEX hedera_trades_answer ON hedera_trades (answer, status);
