CREATE TABLE users (
  id TEXT PRIMARY KEY,
  wallet TEXT,
  created_at INTEGER NOT NULL,
  seen_at INTEGER NOT NULL
);

CREATE TABLE plans (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  plan TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE decisions (
  user_id TEXT NOT NULL REFERENCES users(id),
  ms INTEGER NOT NULL,
  kind TEXT NOT NULL,
  entry TEXT NOT NULL,
  PRIMARY KEY (user_id, ms, kind)
);

CREATE TABLE trades (
  hash TEXT PRIMARY KEY,
  chain INTEGER NOT NULL,
  user_id TEXT REFERENCES users(id),
  account TEXT NOT NULL,
  side TEXT NOT NULL,
  token TEXT NOT NULL,
  symbol TEXT NOT NULL,
  decimals INTEGER NOT NULL,
  tokens TEXT NOT NULL,
  eth TEXT NOT NULL,
  gas TEXT NOT NULL,
  eth_usd REAL NOT NULL,
  ts INTEGER NOT NULL,
  block INTEGER NOT NULL
);
CREATE INDEX trades_account ON trades (chain, account, ts);

CREATE TABLE agent_entries (
  topic TEXT NOT NULL,
  seq INTEGER NOT NULL,
  at TEXT NOT NULL,
  message TEXT NOT NULL,
  chunk TEXT,
  PRIMARY KEY (topic, seq)
);
