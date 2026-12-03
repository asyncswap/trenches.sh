const required = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};

const optional = (name: string, fallback: string) => process.env[name] || fallback;

const list = (value: string) =>
  value
    .split(",")
    .map(s => s.trim())
    .filter(Boolean);

export const config = {
  network: optional("HEDERA_NETWORK", "testnet") as "testnet" | "mainnet",
  operatorId: () => required("HEDERA_OPERATOR_ID"),
  operatorKey: () => required("HEDERA_OPERATOR_KEY"),
  signalsTopic: () => required("SIGNALS_TOPIC_ID"),
  decisionsTopic: () => required("DECISIONS_TOPIC_ID"),
  xBearerToken: process.env.X_BEARER_TOKEN,
  xAccounts: list(optional("X_ACCOUNTS", "")),
  signalFile: process.env.SIGNAL_FILE,
  pollSeconds: Number(optional("POLL_SECONDS", "60")),
  minConviction: Number(optional("MIN_CONVICTION", "70")),
  maxTradeHbar: Number(optional("MAX_TRADE_HBAR", "25")),
  dailyCapHbar: Number(optional("DAILY_CAP_HBAR", "100")),
  approvalAboveHbar: Number(optional("APPROVAL_ABOVE_HBAR", "50")),
  slippageBps: Number(optional("SLIPPAGE_BPS", "300")),
  model: optional("TRENCHES_MODEL", "claude-opus-5-5"),
  dryRun: optional("DRY_RUN", "true") !== "false",
};

export const saucerswap = {
  testnet: {
    api: "https://test-api.saucerswap.finance",
    router: "0.0.1414040",
    quoter: "0.0.1390002",
    whbarToken: "0.0.15058",
  },
  mainnet: {
    api: "https://api.saucerswap.finance",
    router: "0.0.3949434",
    quoter: "0.0.3949424",
    whbarToken: "0.0.1456986",
  },
}[config.network];

export const mirrorNode = {
  testnet: "https://testnet.mirrornode.hedera.com",
  mainnet: "https://mainnet.mirrornode.hedera.com",
}[config.network];
