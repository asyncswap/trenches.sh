CREATE TABLE agents (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  key_hash TEXT NOT NULL UNIQUE,
  app TEXT NOT NULL,
  client TEXT,
  created_at INTEGER NOT NULL,
  seen_at INTEGER,
  last TEXT,
  last_at INTEGER,
  hello TEXT,
  hello_at INTEGER,
  removed_at INTEGER
);
CREATE INDEX agents_user ON agents (user_id);

CREATE TABLE proposals (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES agents(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  pool TEXT NOT NULL,
  token TEXT NOT NULL,
  symbol TEXT NOT NULL,
  side TEXT NOT NULL,
  amount TEXT NOT NULL,
  reason TEXT NOT NULL,
  strategy TEXT,
  candle TEXT,
  at INTEGER NOT NULL,
  answer TEXT
);
CREATE INDEX proposals_user ON proposals (user_id, at);
CREATE INDEX proposals_agent ON proposals (agent_id, at);

CREATE TABLE wallets (
  address TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  proved_at INTEGER NOT NULL
);

ALTER TABLE trades ADD COLUMN agent_id TEXT;
ALTER TABLE trades ADD COLUMN proposal_id TEXT;
CREATE UNIQUE INDEX trades_proposal ON trades (proposal_id);
CREATE INDEX trades_agent ON trades (agent_id, ts);
