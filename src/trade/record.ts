import type { Address, Hex } from "viem";
import { saveTrade } from "./ledger";
import type { Pool } from "./market";
import { readReceipt } from "./receipt";
import { publicClient } from "./wallet";

export const recordTrade = async (pool: Pool, side: "buy" | "sell", account: Address, hash: Hex, proposal?: string) => {
  const token = pool.base.address.toLowerCase();
  const { block: _, ...amounts } = await readReceipt(publicClient, side, token, account, hash);
  saveTrade({ account: account.toLowerCase(), side, token, symbol: pool.base.symbol, decimals: pool.base.decimals, hash, ...amounts, ...(proposal ? { proposal } : {}) });
};
