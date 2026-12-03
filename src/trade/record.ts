import type { Address, Hex } from "viem";
import { saveTrade } from "./ledger";
import type { TokenInfo } from "./market";
import { readReceipt } from "./receipt";
import { publicClient } from "./wallet";

export const recordTrade = async (coin: TokenInfo, side: "buy" | "sell", account: Address, hash: Hex, proposal?: string) => {
  const token = coin.address.toLowerCase();
  const { block: _, ...amounts } = await readReceipt(publicClient, side, token, account, hash);
  saveTrade({ account: account.toLowerCase(), side, token, symbol: coin.symbol, decimals: coin.decimals, hash, ...amounts, ...(proposal ? { proposal } : {}) });
};
