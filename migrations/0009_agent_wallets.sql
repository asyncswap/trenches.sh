ALTER TABLE agents ADD COLUMN wallet TEXT;
ALTER TABLE agents ADD COLUMN wallet_key TEXT;
ALTER TABLE agents ADD COLUMN wallet_on INTEGER NOT NULL DEFAULT 1;
CREATE INDEX agents_wallet_key ON agents (wallet_key);
