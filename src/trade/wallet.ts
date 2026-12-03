import { useEffect, useState, useSyncExternalStore } from "react";
import { createPublicClient, createWalletClient, custom, erc20Abi, http, type Address, type EIP1193Provider } from "viem";
import { base } from "viem/chains";

type Announced = { info: { uuid: string; name: string; icon: string; rdns: string }; provider: EIP1193Provider };

export const publicClient = createPublicClient({ chain: base, transport: http("https://mainnet.base.org") });

type State = { wallets: Announced[]; active?: Announced; account?: Address };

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

const BASE_HEX = `0x${base.id.toString(16)}`;

const ensureBase = async (provider: EIP1193Provider) => {
  const current = (await provider.request({ method: "eth_chainId" })) as string;
  if (current.toLowerCase() === BASE_HEX) return;
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: BASE_HEX }] });
  } catch (error) {
    if ((error as { code?: number }).code !== 4902) throw error;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: BASE_HEX,
          chainName: "Base",
          nativeCurrency: base.nativeCurrency,
          rpcUrls: ["https://mainnet.base.org"],
          blockExplorerUrls: ["https://basescan.org"],
        },
      ],
    });
  }
};

let privy: { login: () => void; logout: () => Promise<void> } | undefined;
export const setPrivy = (p: typeof privy) => {
  privy = p;
};

export const setWallet = (active: Announced | undefined, account?: Address) => set({ active, account });

export const connect = async (wallet?: Announced) => {
  if (privy && !wallet) return privy.login();
  const chosen = wallet ?? state.wallets[0];
  const provider = chosen?.provider ?? ((window as { ethereum?: EIP1193Provider }).ethereum as EIP1193Provider | undefined);
  if (!provider) throw new Error("No browser wallet found");
  const [account] = (await provider.request({ method: "eth_requestAccounts" })) as Address[];
  await ensureBase(provider);
  set({ active: chosen ?? { info: { uuid: "injected", name: "Browser wallet", icon: "", rdns: "" }, provider }, account });
  provider.on?.("accountsChanged", (accounts: Address[]) => set({ account: accounts[0] }));
};

export const disconnect = () => (privy ? privy.logout() : set({ active: undefined, account: undefined }));

export const walletClient = async () => {
  if (!state.active || !state.account) throw new Error("Connect a wallet first");
  await ensureBase(state.active.provider);
  return createWalletClient({ account: state.account, chain: base, transport: custom(state.active.provider) });
};

export const useBalances = (account: Address | undefined, tokenAddress: string | undefined, refresh: number) => {
  const [balances, setBalances] = useState<{ eth: bigint; token: bigint } | null>(null);
  useEffect(() => {
    if (!account) return setBalances(null);
    let stopped = false;
    const load = async () => {
      const [eth, tok] = await Promise.all([
        publicClient.getBalance({ address: account }),
        tokenAddress ? publicClient.readContract({ address: tokenAddress as Address, abi: erc20Abi, functionName: "balanceOf", args: [account] }) : Promise.resolve(0n),
      ]);
      if (!stopped) setBalances({ eth, token: tok });
    };
    load().catch(() => {});
    const id = setInterval(() => load().catch(() => {}), 10_000);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [account, tokenAddress, refresh]);
  return balances;
};
