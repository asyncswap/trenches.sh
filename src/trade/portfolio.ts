import { useMemo, useRef } from "react";
import { erc20Abi, formatUnits, type Address } from "viem";
import { clientFor } from "../../worker/rpc";
import { ethPriceUsd } from "./ethPrice";
import { useTrades } from "./ledger";
import { tokenPrices } from "./market";
import { ETH, WETH } from "./swaps";
import { usePoll } from "./ui";
import { FORK, publicClient } from "./wallet";

const USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const client = FORK ? publicClient : clientFor();

export type Holding = { address: string; amount: number; priceUsd: number };

export const totalUsd = (holdings: Holding[], live: Record<string, number>) => holdings.reduce((sum, h) => sum + h.amount * (live[h.address] || h.priceUsd), 0);

const load = async (account: Address, tokens: string[]): Promise<Holding[]> => {
  const [eth, ethUsd, held] = await Promise.all([
    client.getBalance({ address: account }),
    ethPriceUsd(client),
    client.multicall({
      allowFailure: true,
      contracts: tokens.flatMap(address => [
        { address: address as Address, abi: erc20Abi, functionName: "balanceOf", args: [account] } as const,
        { address: address as Address, abi: erc20Abi, functionName: "decimals" } as const,
      ]),
    }),
  ]);
  const coins = tokens.flatMap((address, i) => {
    const [balance, decimals] = [held[i * 2], held[i * 2 + 1]];
    return balance?.status === "success" && decimals?.status === "success" && balance.result ? [{ address, amount: Number(formatUnits(balance.result as bigint, decimals.result as number)) }] : [];
  });
  const prices = await tokenPrices(coins.map(c => c.address).filter(a => a !== WETH));
  return [{ address: ETH, amount: Number(formatUnits(eth, 18)), priceUsd: ethUsd }, ...coins.map(c => ({ ...c, priceUsd: c.address === WETH ? ethUsd : (prices[c.address] ?? 0) }))];
};

export const usePortfolio = (account: Address | undefined, open: string[], refresh: number) => {
  const trades = useTrades();
  const traded = useMemo(() => trades.filter(t => t.account.toLowerCase() === account?.toLowerCase()).map(t => t.token.toLowerCase()), [trades, account]);
  const tokens = [...new Set([WETH, USDC, ...open, ...traded])].filter(t => t !== ETH).sort().join();
  const last = useRef<{ account: Address; holdings: Holding[] }>(undefined);
  const { value } = usePoll(async () => account && { account, holdings: await load(account, tokens.split(",")) }, [account, tokens, refresh], 20_000);
  if (value) last.current = value;
  return last.current?.account === account ? last.current?.holdings : undefined;
};
