CREATE TABLE agent_keys (
  key_hash TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES agents(id),
  kind TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX agent_keys_agent ON agent_keys (agent_id, kind, created_at);
