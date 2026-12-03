import { getPermissionStatus, prepareSpendCallData } from "@base-org/account/spend-permission/node";
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, formatEther, http, parseEther, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { house } from "./config";
import { tool } from "./mcp";

const [file, amount = "0.0005", token] = process.argv.slice(2);
if (!file) throw new Error("usage: bun run agents:spend-test <permission.json> [ethAmount] [tokenToBuy]");

const key = process.env.SPEND_TEST_AGENT_KEY ?? house.walletKey("claude");
if (!key) throw new Error("Set SPEND_TEST_AGENT_KEY or CLAUDE_AGENT_KEY in agents/.env");

const permission = JSON.parse(readFileSync(file, "utf8"));
const account = privateKeyToAccount(key as Hex);
const chain = createPublicClient({ chain: base, transport: http(house.rpc) });
const wallet = createWalletClient({ account, chain: base, transport: http(house.rpc) });

if (permission.permission?.spender?.toLowerCase() !== account.address.toLowerCase()) {
  throw new Error(`The permission's spender is ${permission.permission?.spender}, but this agent is ${account.address}`);
}

const status = await getPermissionStatus(permission);
console.log(`permission: active ${status.isActive}, remaining ${formatEther(status.remainingSpend)} ETH this period`);

const before = await chain.getBalance({ address: account.address });
const calls = await prepareSpendCallData(permission, parseEther(amount), account.address, { rpcUrl: house.rpc });
for (const call of calls) {
  const hash = await wallet.sendTransaction({ to: call.to, data: call.data, value: call.value });
  const receipt = await chain.waitForTransactionReceipt({ hash });
  console.log(`${receipt.status}  ${hash}`);
  if (receipt.status !== "success") throw new Error("spend reverted");
}
const after = await chain.getBalance({ address: account.address });
console.log(`agent ETH ${formatEther(before)} → ${formatEther(after)} (gas paid by the agent)`);

if (token) {
  const prepared = await tool<{ step: string; transaction?: { to: Hex; data: Hex; value?: string } }>("prepare_trade", { side: "buy", token, amount, swapper: account.address });
  const tx = prepared.transaction!;
  const hash = await wallet.sendTransaction({ to: tx.to, data: tx.data, value: BigInt(tx.value || "0") });
  const receipt = await chain.waitForTransactionReceipt({ hash });
  console.log(`swap ${receipt.status}  https://basescan.org/tx/${hash}`);
}
