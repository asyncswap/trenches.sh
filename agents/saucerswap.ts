import { AccountAllowanceApproveTransaction, ContractExecuteTransaction, ContractId, Hbar, TokenId } from "@hiero-ledger/sdk";
import { createPublicClient, encodeFunctionData, encodePacked, http, parseAbi, type Hex } from "viem";
import { hedera as hederaMainnet, hederaTestnet } from "viem/chains";
import { config, mirrorNode, saucerswap } from "./config";
import { hedera, operatorId } from "./hedera";

const routerAbi = parseAbi([
  "struct ExactInputParams { bytes path; address recipient; uint256 deadline; uint256 amountIn; uint256 amountOutMinimum; }",
  "function exactInput(ExactInputParams params) payable returns (uint256 amountOut)",
  "function unwrapWHBAR(uint256 amountMinimum, address recipient) payable",
  "function refundETH() payable",
  "function multicall(bytes[] data) payable returns (bytes[] results)",
]);

const quoterAbi = parseAbi([
  "function quoteExactInput(bytes path, uint256 amountIn) returns (uint256 amountOut, uint160[] sqrtPriceX96AfterList, uint32[] initializedTicksCrossedList, uint256 gasEstimate)",
]);

const evm = createPublicClient({ chain: config.network === "mainnet" ? hederaMainnet : hederaTestnet, transport: http() });

const tokenAddress = (id: string) => `0x${TokenId.fromString(id).toEvmAddress()}` as Hex;
const contractAddress = (id: string) => `0x${ContractId.fromString(id).toEvmAddress()}` as Hex;

const operatorAddress = async () => {
  const res = await fetch(`${mirrorNode}/api/v1/accounts/${operatorId()}?transactions=false`);
  if (!res.ok) throw new Error(`mirror node ${res.status}`);
  return ((await res.json()) as { evm_address: Hex }).evm_address;
};

const path = (tokenIn: string, fee: number, tokenOut: string) =>
  encodePacked(["address", "uint24", "address"], [tokenAddress(tokenIn), fee, tokenAddress(tokenOut)]);

export const quote = async (tokenIn: string, fee: number, tokenOut: string, amountIn: bigint) => {
  const { result } = await evm.simulateContract({
    address: contractAddress(saucerswap.quoter),
    abi: quoterAbi,
    functionName: "quoteExactInput",
    args: [path(tokenIn, fee, tokenOut), amountIn],
  });
  return result[0];
};

const minOut = (amountOut: bigint) => (amountOut * BigInt(10_000 - config.slippageBps)) / 10_000n;

const deadline = () => BigInt(Math.floor(Date.now() / 1000) + 300);

const execute = async (calls: Hex[], payableTinybar: bigint) => {
  const data = encodeFunctionData({ abi: routerAbi, functionName: "multicall", args: [calls] });
  const tx = new ContractExecuteTransaction()
    .setContractId(ContractId.fromString(saucerswap.router))
    .setGas(1_500_000)
    .setFunctionParameters(Buffer.from(data.slice(2), "hex"));
  if (payableTinybar > 0n) tx.setPayableAmount(Hbar.fromTinybars(payableTinybar.toString()));
  const response = await tx.execute(hedera());
  const receipt = await response.getReceipt(hedera());
  return { txId: response.transactionId.toString(), status: receipt.status.toString() };
};

export const buyWithHbar = async (tokenId: string, fee: number, hbar: number) => {
  const amountIn = BigInt(Math.round(hbar * 1e8));
  const expected = await quote(saucerswap.whbarToken, fee, tokenId, amountIn);
  const recipient = await operatorAddress();
  const swap = encodeFunctionData({
    abi: routerAbi,
    functionName: "exactInput",
    args: [{ path: path(saucerswap.whbarToken, fee, tokenId), recipient, deadline: deadline(), amountIn, amountOutMinimum: minOut(expected) }],
  });
  const refund = encodeFunctionData({ abi: routerAbi, functionName: "refundETH" });
  if (config.dryRun) return { dryRun: true, amountIn, expected };
  return { ...(await execute([swap, refund], amountIn)), amountIn, expected };
};

export const sellForHbar = async (tokenId: string, fee: number, amountIn: bigint) => {
  const expected = await quote(tokenId, fee, saucerswap.whbarToken, amountIn);
  const router = contractAddress(saucerswap.router);
  const recipient = await operatorAddress();
  const swap = encodeFunctionData({
    abi: routerAbi,
    functionName: "exactInput",
    args: [{ path: path(tokenId, fee, saucerswap.whbarToken), recipient: router, deadline: deadline(), amountIn, amountOutMinimum: minOut(expected) }],
  });
  const unwrap = encodeFunctionData({ abi: routerAbi, functionName: "unwrapWHBAR", args: [0n, recipient] });
  if (config.dryRun) return { dryRun: true, amountIn, expected };
  const approval = await new AccountAllowanceApproveTransaction()
    .approveTokenAllowance(TokenId.fromString(tokenId), operatorId(), ContractId.fromString(saucerswap.router).toString(), Number(amountIn))
    .execute(hedera());
  await approval.getReceipt(hedera());
  return { ...(await execute([swap, unwrap], 0n)), amountIn, expected };
};
