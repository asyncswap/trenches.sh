export const deskConfig = {
  network: "testnet" as "testnet" | "mainnet",
  signalsTopic: "",
  decisionsTopic: "",
};

export const mirror = (network: string) =>
  network === "mainnet" ? "https://mainnet.mirrornode.hedera.com" : "https://testnet.mirrornode.hedera.com";

export const hashscan = (network: string) => `https://hashscan.io/${network}`;
