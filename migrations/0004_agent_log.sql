CREATE TABLE agent_log (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  agent_id TEXT NOT NULL REFERENCES agents(id),
  at INTEGER NOT NULL,
  text TEXT NOT NULL,
  error TEXT
);
CREATE INDEX agent_log_user ON agent_log (user_id, id);
