import { getPermissionStatus, prepareSpendCallData } from "@base-org/account/spend-permission/node";
import { existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { createPublicClient, createWalletClient, formatEther, http, isAddress, parseEther, type Address, type Hex } from "viem";
import { base } from "viem/chains";
import { anvilAccount } from "../../dev/anvil";
import { house } from "./config";
import { tool } from "./mcp";
import { checkPermission, PERMISSION_FILE, testAgent } from "./permission";

const { values } = parseArgs({
  options: { amount: { type: "string", default: "0.0005" }, token: { type: "string" }, file: { type: "string", default: PERMISSION_FILE }, send: { type: "boolean", default: false } },
});
if (values.token && !isAddress(values.token)) throw new Error("--token must be a token address on Base");
if (!existsSync(values.file)) throw new Error("No signed permission yet. Open the dashboard with bun run dev, press P and sign one");

const agent = testAgent(process.env);
const local = ["127.0.0.1", "localhost"].includes(new URL(house.rpc).hostname);
if (!local && Array.from({ length: 10 }, (_, i) => anvilAccount(i).address).includes(agent.address)) throw new Error("That is a public anvil key. Use it only on the fork.");
const permission = checkPermission(JSON.parse(readFileSync(values.file, "utf8")), agent.address);
const options = { rpcUrl: house.rpc };
const chain = createPublicClient({ chain: base, transport: http(house.rpc) });
const wallet = createWalletClient({ account: agent, chain: base, transport: http(house.rpc) });
const amount = parseEther(values.amount);

const status = await getPermissionStatus(permission as never, options);
const [gas, funds] = await Promise.all([chain.getBalance({ address: agent.address }), chain.getBalance({ address: permission.permission.account as Address })]);
console.log(`permission  ${status.isRevoked ? "revoked" : status.isExpired ? "expired" : "active"}, ${formatEther(status.remainingSpend)} ETH left this period`);
console.log(`agent       ${agent.address}  ${formatEther(gas)} ETH for gas`);
console.log(`account     ${permission.permission.account}  ${formatEther(funds)} ETH`);
if (!status.isActive) throw new Error("The permission is not active");

const calls = await prepareSpendCallData(permission as never, amount, undefined, options);
await chain.call({ account: agent.address, to: calls[0]!.to, data: calls[0]!.data }).catch(e => {
  console.error(`rejected    the contract refused the ${calls.length === 2 ? "signature" : "spend"}: ${e.shortMessage ?? e.message}`);
  process.exit(1);
});
console.log(`simulated   ${calls.length === 2 ? "approval with your signature" : "spend"} succeeds`);

type Prepared = { step: string; transaction?: { to: Hex; data: Hex; value?: string } };
const trade = values.token ? { side: "buy", token: values.token, amount: values.amount, swapper: agent.address } : undefined;
if (trade) console.log("quote      ", JSON.stringify(await tool("quote_trade", trade)));

const problems = [funds < amount ? `the account holds less than ${values.amount} ETH` : "", gas === 0n ? "the agent has no ETH for gas" : ""].filter(Boolean);
if (problems.length) console.log(`not ready   ${problems.join(", ")}`);
if (!values.send) {
  console.log("\nNothing was sent. Add --send to spend real ETH.");
  process.exit(0);
}
if (problems.length) process.exit(1);

const send = async (label: string, tx: { to: Hex; data: Hex; value?: bigint }) => {
  const hash = await wallet.sendTransaction(tx);
  const receipt = await chain.waitForTransactionReceipt({ hash });
  console.log(`${label.padEnd(11)} ${receipt.status}  https://basescan.org/tx/${hash}`);
  if (receipt.status !== "success") throw new Error(`${label} reverted`);
};

if (calls.length === 2) await send("approve", calls[0]!);
await send("spend", calls[calls.length - 1]!);
if (trade) {
  const prepared = await tool<Prepared>("prepare_trade", trade);
  if (!prepared.transaction) throw new Error(`expected a swap, got ${prepared.step}`);
  await send("swap", { ...prepared.transaction, value: BigInt(prepared.transaction.value || "0") });
}
process.exit(0);
