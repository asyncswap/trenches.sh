import { erc20Abi, parseEventLogs, type Address, type Hex, type PublicClient, type Transport } from "viem";
import type { base } from "viem/chains";
import { ethPriceUsd } from "./ethPrice";
import type { LedgerTrade } from "./fills";

type Reader = Pick<PublicClient<Transport, typeof base>, "getTransactionReceipt" | "getBlock" | "getBalance" | "readContract">;

export const readReceipt = async (client: Reader, side: "buy" | "sell", token: string, account: string, hash: string): Promise<Pick<LedgerTrade, "tokens" | "eth" | "gas" | "ethUsd" | "ts"> & { block: number }> => {
  const receipt = await client.getTransactionReceipt({ hash: hash as Hex });
  if (receipt.status !== "success") throw new Error("that transaction failed");
  const address = account as Address;
  const [block, before, after, ethUsd] = await Promise.all([
    client.getBlock({ blockNumber: receipt.blockNumber }),
    client.getBalance({ address, blockNumber: receipt.blockNumber - 1n }),
    client.getBalance({ address, blockNumber: receipt.blockNumber }),
    ethPriceUsd(client, receipt.blockNumber),
  ]);
  const me = account.toLowerCase();
  const gas = receipt.from.toLowerCase() === me ? receipt.gasUsed * receipt.effectiveGasPrice + (receipt.l1Fee ?? 0n) : 0n;
  const received = after - before + gas;
  const eth = side === "sell" ? received : -received;
  const moved = parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: receipt.logs }).filter(l => l.address.toLowerCase() === token.toLowerCase());
  const sum = (end: "from" | "to") => moved.filter(l => l.args[end].toLowerCase() === me).reduce((s, l) => s + l.args.value, 0n);
  const tokens = side === "buy" ? sum("to") - sum("from") : sum("from") - sum("to");
  if (eth <= 0n || tokens <= 0n) throw new Error("could not read the amounts from the receipt");
  return { tokens: tokens.toString(), eth: eth.toString(), gas: gas.toString(), ethUsd, ts: Number(block.timestamp) * 1000, block: Number(receipt.blockNumber) };
};
