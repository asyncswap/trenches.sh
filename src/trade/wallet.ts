import { useEffect, useState, useSyncExternalStore } from "react";
import { createPublicClient, createWalletClient, custom, erc20Abi, http, type Address, type EIP1193Provider } from "viem";
import { base, hederaTestnet, type Chain } from "viem/chains";
import { EVM, type EvmChain, type EvmKey } from "./chains";

type Announced = { info: { uuid: string; name: string; icon: string; rdns: string }; provider: EIP1193Provider };

export const FORK = (() => {
  try {
    return process.env.BUN_PUBLIC_FORK === "1";
  } catch {
    return false;
  }
})();
const FORK_RPC = "http://127.0.0.1:8545";

const readerFor = (c: EvmChain) => createPublicClient({ chain: c.viem, transport: http(FORK && c.key === "base" ? FORK_RPC : c.reads[0]) });
let current: EvmChain = EVM.base;
export let publicClient = readerFor(current);
export const walletChain = () => current;
export const setWalletChain = (key: EvmKey) => {
  if (current.key === key) return;
  current = EVM[key];
  publicClient = readerFor(current);
};

const TEST_ETH = 10n ** 19n;

const connectFork = async () => {
  const provider = createPublicClient({ chain: base, transport: http(FORK_RPC) }) as unknown as EIP1193Provider;
  const own = state.profile?.address;
  const [first] = (await provider.request({ method: "eth_accounts" })) as Address[];
  const account = own ?? first;
  if (!account) throw new Error("No anvil accounts. Start the fork with bun run fork");
  if (own) {
    const request = provider.request as (args: { method: string; params: unknown[] }) => Promise<unknown>;
    await request({ method: "anvil_impersonateAccount", params: [own] });
    if (BigInt((await request({ method: "eth_getBalance", params: [own, "latest"] })) as string) < TEST_ETH / 100n) await request({ method: "anvil_setBalance", params: [own, `0x${TEST_ETH.toString(16)}`] });
  }
  set({ active: { info: { uuid: "anvil", name: "Anvil", icon: "", rdns: "" }, provider }, account });
};

export type Profile = { name?: string; handle?: string; image?: string; address?: Address };
type State = { wallets: Announced[]; active?: Announced; account?: Address; profile?: Profile; loginBlocked?: boolean };

let state: State = { wallets: [] };
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => {
  state = { ...state, ...next };
  listeners.forEach(l => l());
};

if (typeof window !== "undefined") {
  window.addEventListener("eip6963:announceProvider", event => {
    const detail = (event as CustomEvent<Announced>).detail;
    if (!state.wallets.some(w => w.info.uuid === detail.info.uuid)) set({ wallets: [...state.wallets, detail] });
  });
  window.dispatchEvent(new Event("eip6963:requestProvider"));
}

export const useWallet = () =>
  useSyncExternalStore(
    l => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );

const ensureChain = async (provider: EIP1193Provider, chain: Chain, explorer: string) => {
  const hex = `0x${chain.id.toString(16)}`;
  const current = (await provider.request({ method: "eth_chainId" })) as string;
  if (current.toLowerCase() === hex) return;
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
  } catch (error) {
    if ((error as { code?: number }).code !== 4902) throw error;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [{ chainId: hex, chainName: chain.name, nativeCurrency: chain.nativeCurrency, rpcUrls: [chain.rpcUrls.default.http[0]!], blockExplorerUrls: [explorer] }],
    });
  }
};

const ensureEvm = (provider: EIP1193Provider) => ensureChain(provider, current.viem, current.explorer);

let privy: { ready: boolean; login: () => void; loginSocial: () => void; logout: () => Promise<void>; token: () => Promise<string | null>; identity: () => Promise<string | null> } | undefined;
export const accessToken = async () => (FORK ? "fork" : ((await privy?.token()) ?? null));
export const identity = async () => (FORK ? null : ((await privy?.identity().catch(() => null)) ?? null));
export const setPrivy = (p: typeof privy) => {
  privy = p;
};

export const LOGIN_BLOCKED = "Log in cannot reach Privy. A VPN often causes this: turn it off or pick another server, then reload.";
export const setLoginBlocked = (loginBlocked: boolean) => state.loginBlocked !== loginBlocked && set({ loginBlocked });
const loginReady = () => {
  if (privy && !privy.ready) throw new Error(state.loginBlocked ? LOGIN_BLOCKED : "Log in is still loading. Try again in a moment.");
};

export const setWallet = (active: Announced | undefined, account?: Address) => set({ active, account });

export const setProfile = (profile?: Profile) => {
  const before = state.profile?.address;
  set({ profile });
  if (!FORK || profile?.address === before) return;
  if (profile?.address) connectFork().catch(e => console.error((e as Error).message));
  else set({ active: undefined, account: undefined });
};

export const openLogin = () => {
  if (!privy) throw new Error("Login is not set up here. Add the Privy app ID");
  loginReady();
  privy.loginSocial();
};

export const logout = async () => privy?.logout();

export const connect = async (wallet?: Announced) => {
  if (FORK) return connectFork();
  if (privy && !wallet) return (loginReady(), privy.login());
  const chosen = wallet ?? state.wallets[0];
  const provider = chosen?.provider ?? ((window as { ethereum?: EIP1193Provider }).ethereum as EIP1193Provider | undefined);
  if (!provider) throw new Error("No browser wallet found");
  const [account] = (await provider.request({ method: "eth_requestAccounts" })) as Address[];
  await ensureEvm(provider);
  set({ active: chosen ?? { info: { uuid: "injected", name: "Browser wallet", icon: "", rdns: "" }, provider }, account });
  provider.on?.("accountsChanged", (accounts: Address[]) => set({ account: accounts[0] }));
};

export const disconnect = () => (privy && !FORK ? privy.logout() : set({ active: undefined, account: undefined }));

export const walletClient = async (key?: EvmKey) => {
  if (!state.active || !state.account) throw new Error("Connect a wallet first");
  const on = key ? EVM[key] : current;
  await ensureChain(state.active.provider, on.viem, on.explorer);
  return createWalletClient({ account: state.account, chain: on.viem, transport: custom(state.active.provider) });
};

export const hederaWalletClient = async () => {
  if (!state.active || !state.account) throw new Error("Log in first");
  await ensureChain(state.active.provider, hederaTestnet, "https://hashscan.io/testnet");
  return createWalletClient({ account: state.account, chain: hederaTestnet, transport: custom(state.active.provider) });
};

export const useBalances = (account: Address | undefined, tokenAddress: string | undefined, refresh: number, quoteAddress?: string) => {
  const [balances, setBalances] = useState<{ of: string; eth: bigint; token: bigint; quote: bigint } | null>(null);
  const of = [account, tokenAddress, quoteAddress].join();
  useEffect(() => {
    if (!account) return setBalances(null);
    let stopped = false;
    const load = async () => {
      const held = (token?: string) => (token ? publicClient.readContract({ address: token as Address, abi: erc20Abi, functionName: "balanceOf", args: [account] }) : Promise.resolve(0n));
      const [eth, token, quote] = await Promise.all([publicClient.getBalance({ address: account }), held(tokenAddress), held(quoteAddress)]);
      if (!stopped) setBalances({ of, eth, token, quote });
    };
    load().catch(() => {});
    const id = setInterval(() => load().catch(() => {}), 10_000);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [account, tokenAddress, quoteAddress, refresh]);
  return balances?.of === of ? balances : null;
};
