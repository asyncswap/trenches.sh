import { createPublicClient, encodeFunctionData, encodePacked, erc20Abi, http, parseAbi, type Address, type Hex } from "viem";
import { hederaTestnet } from "viem/chains";
import { hederaWalletClient } from "./wallet";

export const MIRROR = "https://testnet.mirrornode.hedera.com/api/v1";
const ROUTER = "0.0.1414040";
const QUOTER = "0.0.1390002";
const WHBAR = "0.0.15058";
const SLIPPAGE_BPS = 300n;
const WEIBAR_PER_TINYBAR = 10n ** 10n;

export const longZero = (id: string) => `0x${BigInt(id.split(".")[2]!).toString(16).padStart(40, "0")}` as Address;

const routerAbi = parseAbi([
  "struct ExactInputParams { bytes path; address recipient; uint256 deadline; uint256 amountIn; uint256 amountOutMinimum; }",
  "function exactInput(ExactInputParams params) payable returns (uint256 amountOut)",
  "function unwrapWHBAR(uint256 amountMinimum, address recipient) payable",
  "function refundETH() payable",
  "function multicall(bytes[] data) payable returns (bytes[] results)",
]);
const quoterAbi = parseAbi(["function quoteExactInput(bytes path, uint256 amountIn) returns (uint256 amountOut, uint160[] sqrtPriceX96AfterList, uint32[] initializedTicksCrossedList, uint256 gasEstimate)"]);
const associateAbi = parseAbi(["function associate() returns (uint256 responseCode)"]);

export const rpc = createPublicClient({ chain: hederaTestnet, transport: http() });

const path = (tokenIn: string, fee: number, tokenOut: string) => encodePacked(["address", "uint24", "address"], [longZero(tokenIn), fee, longZero(tokenOut)]);

const quote = async (tokenIn: string, fee: number, tokenOut: string, amountIn: bigint) => {
  const { result } = await rpc.simulateContract({ address: longZero(QUOTER), abi: quoterAbi, functionName: "quoteExactInput", args: [path(tokenIn, fee, tokenOut), amountIn] });
  return result[0];
};

const minOut = (n: bigint) => (n * (10_000n - SLIPPAGE_BPS)) / 10_000n;
const deadline = () => BigInt(Math.floor(Date.now() / 1000) + 300);

const associated = async (account: Address, tokenId: string) => {
  const res = await fetch(`${MIRROR}/accounts/${account}/tokens?token.id=${tokenId}`);
  if (!res.ok) return false;
  return ((await res.json()) as { tokens: unknown[] }).tokens.length > 0;
};

const confirm = async (hash: Hex) => {
  const receipt = await rpc.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("Hedera reverted the trade");
  return hash;
};

export type HederaStep = (text: string) => void;

export const buyOnHedera = async (account: Address, tokenId: string, fee: number, hbar: number, onStep: HederaStep) => {
  const tinybars = BigInt(Math.round(hbar * 1e8));
  const wallet = await hederaWalletClient();
  if (!(await associated(account, tokenId))) {
    onStep("Adding the token to your Hedera account…");
    await confirm(await wallet.writeContract({ address: longZero(tokenId), abi: associateAbi, functionName: "associate", chain: hederaTestnet, account }));
  }
  onStep("Getting a SaucerSwap quote…");
  const expected = await quote(WHBAR, fee, tokenId, tinybars);
  const swap = encodeFunctionData({ abi: routerAbi, functionName: "exactInput", args: [{ path: path(WHBAR, fee, tokenId), recipient: account, deadline: deadline(), amountIn: tinybars, amountOutMinimum: minOut(expected) }] });
  const refund = encodeFunctionData({ abi: routerAbi, functionName: "refundETH" });
  onStep("Confirm the buy in your wallet…");
  const hash = await wallet.writeContract({ address: longZero(ROUTER), abi: routerAbi, functionName: "multicall", args: [[swap, refund]], value: tinybars * WEIBAR_PER_TINYBAR, chain: hederaTestnet, account });
  onStep("Waiting for Hedera…");
  return { hash: await confirm(hash), expected };
};

export const sellOnHedera = async (account: Address, tokenId: string, fee: number, amountIn: bigint, onStep: HederaStep) => {
  if (amountIn <= 0n) throw new Error("Nothing to sell.");
  const wallet = await hederaWalletClient();
  const router = longZero(ROUTER);
  const allowance = await rpc.readContract({ address: longZero(tokenId), abi: erc20Abi, functionName: "allowance", args: [account, router] });
  if (allowance < amountIn) {
    onStep("Approve SaucerSwap in your wallet…");
    await confirm(await wallet.writeContract({ address: longZero(tokenId), abi: erc20Abi, functionName: "approve", args: [router, amountIn], chain: hederaTestnet, account }));
  }
  onStep("Getting a SaucerSwap quote…");
  const expected = await quote(tokenId, fee, WHBAR, amountIn);
  const swap = encodeFunctionData({ abi: routerAbi, functionName: "exactInput", args: [{ path: path(tokenId, fee, WHBAR), recipient: router, deadline: deadline(), amountIn, amountOutMinimum: minOut(expected) }] });
  const unwrap = encodeFunctionData({ abi: routerAbi, functionName: "unwrapWHBAR", args: [0n, account] });
  onStep("Confirm the sell in your wallet…");
  const hash = await wallet.writeContract({ address: router, abi: routerAbi, functionName: "multicall", args: [[swap, unwrap]], chain: hederaTestnet, account });
  onStep("Waiting for Hedera…");
  return { hash: await confirm(hash), expected };
};
