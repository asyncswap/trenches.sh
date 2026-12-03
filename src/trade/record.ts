import { erc20Abi, parseEventLogs, type Address, type Hex } from "viem";
import { ethPriceUsd } from "./ethPrice";
import { saveTrade } from "./ledger";
import type { Pool } from "./market";
import { publicClient } from "./wallet";

export const recordTrade = async (pool: Pool, side: "buy" | "sell", account: Address, hash: Hex) => {
  const receipt = await publicClient.getTransactionReceipt({ hash });
  const [block, before, after, ethUsd] = await Promise.all([
    publicClient.getBlock({ blockNumber: receipt.blockNumber }),
    publicClient.getBalance({ address: account, blockNumber: receipt.blockNumber - 1n }),
    publicClient.getBalance({ address: account, blockNumber: receipt.blockNumber }),
    ethPriceUsd(publicClient, receipt.blockNumber),
  ]);
  const me = account.toLowerCase();
  const gas = receipt.from.toLowerCase() === me ? receipt.gasUsed * receipt.effectiveGasPrice + (receipt.l1Fee ?? 0n) : 0n;
  const received = after - before + gas;
  const eth = side === "sell" ? received : -received;
  const moved = parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: receipt.logs }).filter(l => l.address.toLowerCase() === pool.base.address.toLowerCase());
  const sum = (end: "from" | "to") => moved.filter(l => l.args[end].toLowerCase() === me).reduce((s, l) => s + l.args.value, 0n);
  const tokens = side === "buy" ? sum("to") - sum("from") : sum("from") - sum("to");
  if (eth <= 0n || tokens <= 0n) throw new Error("could not read the amounts from the receipt");
  saveTrade({
    account: me,
    side,
    token: pool.base.address.toLowerCase(),
    symbol: pool.base.symbol,
    decimals: pool.base.decimals,
    tokens: tokens.toString(),
    eth: eth.toString(),
    gas: gas.toString(),
    ethUsd,
    ts: Number(block.timestamp) * 1000,
    hash,
  });
};
