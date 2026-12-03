import { erc20Abi, formatEther, formatUnits, parseEther, type Address, type Hex } from "viem";
import { anvilKey, fork, FORK_RPC } from "../../dev/anvil";
import { forkAgent, FORK_PERMISSION_FILE as FILE, signForkPermission } from "../../dev/fork-permission";

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const token = (process.argv[2] ?? USDC) as Address;
const account = (await signForkPermission("0.001", 1)).permission.account as Address;

const spend = (...args: string[]) =>
  Bun.spawn(["bun", "agents/house/spend-test.ts", "--file", FILE, ...args], {
    env: { ...process.env, BASE_RPC_URL: FORK_RPC, SPEND_TEST_AGENT_KEY: anvilKey(2) as Hex },
    stdout: "inherit",
    stderr: "inherit",
  }).exited;

const holdings = () => fork.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [forkAgent] });
const [decimals, symbol, tokensBefore, ethBefore] = await Promise.all([
  fork.readContract({ address: token, abi: erc20Abi, functionName: "decimals" }),
  fork.readContract({ address: token, abi: erc20Abi, functionName: "symbol" }),
  holdings(),
  fork.getBalance({ address: account }),
]);

const code = await spend("--amount", "0.0005", "--token", token, "--send");
if (code !== 0) process.exit(code);
const spent = ethBefore - (await fork.getBalance({ address: account }));
const bought = (await holdings()) - tokensBefore;
console.log(`\naccount paid ${formatEther(spent)} ETH, agent received ${formatUnits(bought, decimals)} ${symbol}`);
if (spent !== parseEther("0.0005") || bought <= 0n) throw new Error("the swap was not paid for by the permission");

console.log("\nspending past the allowance:");
if ((await spend("--amount", "0.0006", "--send")) === 0) throw new Error("the allowance was not enforced");
console.log("\nThe permission paid for the swap and the limit held, on a fork with no real ETH.");
