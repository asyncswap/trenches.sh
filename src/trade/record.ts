import type { Address, Hex } from "viem";
import { saveTrade, type LedgerTrade } from "./ledger";
import type { TokenInfo } from "./market";
import { readReceipt } from "./receipt";
import { publicClient, walletChain } from "./wallet";

export const recordTrade = async (coin: TokenInfo, side: "buy" | "sell", account: Address, hash: Hex, proposal?: string) => {
  const token = coin.address.toLowerCase();
  const { block: _, ...amounts } = await readReceipt(publicClient, side, token, account, hash);
  const trade: LedgerTrade = { account: account.toLowerCase(), side, token, symbol: coin.symbol, decimals: coin.decimals, hash, ...amounts, ...(proposal ? { proposal } : {}), ...(walletChain().id === 8453 ? {} : { chain: walletChain().id }) };
  saveTrade(trade);
  return trade;
};
