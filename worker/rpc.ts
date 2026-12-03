import { createPublicClient, fallback, http } from "viem";
import { base } from "viem/chains";

export const LOGS_RPC = "https://base-rpc.publicnode.com";
export const BACKUP_RPC = "https://gateway.tenderly.co/public/base";
const READS = ["https://mainnet.base.org", LOGS_RPC, BACKUP_RPC, "https://base.drpc.org"];

const make = (urls: string[]) => createPublicClient({ chain: base, transport: fallback(urls.map(url => http(url, { timeout: 8_000, retryCount: 0 })), { retryCount: 1 }) });
const clients = new Map<string, ReturnType<typeof make>>();

export const clientFor = (...urls: string[]) => {
  const list = urls.length ? urls : READS;
  const key = list.join(" ");
  if (!clients.has(key)) clients.set(key, make(list));
  return clients.get(key)!;
};
