import { createPublicClient, fallback, http, type Chain } from "viem";
import { base } from "viem/chains";
import { EVM, type EvmKey } from "../src/trade/chains";

export const LOGS_RPC = "https://base-rpc.publicnode.com";
export const BACKUP_RPC = "https://gateway.tenderly.co/public/base";

const make = (chain: Chain, urls: string[]) => createPublicClient({ chain, transport: fallback(urls.map(url => http(url, { timeout: 8_000, retryCount: 0 })), { retryCount: 1 }) });
const clients = new Map<string, ReturnType<typeof make>>();

const cached = (chain: Chain, urls: string[]) => {
  const key = `${chain.id} ${urls.join(" ")}`;
  if (!clients.has(key)) clients.set(key, make(chain, urls));
  return clients.get(key)!;
};

export const clientFor = (...urls: string[]) => cached(base, urls.length ? urls : EVM.base.reads);

export const chainClient = (key: EvmKey, own?: string) => cached(EVM[key].viem, own ? [own, ...EVM[key].reads] : EVM[key].reads);

export const ownRpc = (env: object, key: EvmKey) => {
  const url = (env as Record<string, unknown>)[EVM[key].rpcEnv];
  return typeof url === "string" && url ? url : undefined;
};

export const ownClient = (env: object, key: EvmKey) => chainClient(key, ownRpc(env, key));
