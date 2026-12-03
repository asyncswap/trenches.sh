const optional = (name: string, fallback: string) => process.env[name] || fallback;

export type AgentId = "claude" | "gpt" | "grok";

export const AGENTS: { id: AgentId; name: string; model: string; provider: "anthropic" | "openai" | "xai" }[] = [
  { id: "claude", name: "Claude", model: optional("CLAUDE_MODEL", "claude-opus-5-5"), provider: "anthropic" },
  { id: "gpt", name: "GPT", model: optional("GPT_MODEL", "gpt-5"), provider: "openai" },
  { id: "grok", name: "Grok", model: optional("GROK_MODEL", "grok-4"), provider: "xai" },
];

export const house = {
  owner: { handle: optional("OWNER_X", "").replace(/^@/, "") || undefined, image: optional("OWNER_IMAGE", "") || undefined },
  trenchesUrl: optional("TRENCHES_URL", "http://localhost:3311"),
  network: optional("HEDERA_NETWORK", "testnet") as "testnet" | "mainnet",
  rpc: optional("BASE_RPC_URL", "https://mainnet.base.org"),
  only: optional("HOUSE_AGENTS", "claude,gpt,grok").split(",").map(s => s.trim()) as AgentId[],
  budgetEth: Number(optional("BUDGET_ETH", "0.01")),
  maxTradePct: Number(optional("MAX_TRADE_PCT", "25")),
  maxPositions: Number(optional("MAX_POSITIONS", "3")),
  minLiquidityUsd: Number(optional("MIN_LIQUIDITY_USD", "50000")),
  gasReserveEth: Number(optional("GAS_RESERVE_ETH", "0.0005")),
  candidates: Number(optional("CANDIDATES", "5")),
  dryRun: optional("DRY_RUN", "true") !== "false",
  walletKey: (id: AgentId) => process.env[`${id.toUpperCase()}_AGENT_KEY`],
  topic: (id: AgentId) => process.env[`${id.toUpperCase()}_TOPIC_ID`],
  apiKey: (provider: string) => process.env[provider === "anthropic" ? "ANTHROPIC_API_KEY" : provider === "openai" ? "OPENAI_API_KEY" : "XAI_API_KEY"],
};
