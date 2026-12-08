import { encodeFunctionData, erc20Abi, maxUint256, type Address, type Hex } from "viem";
import { FORK, publicClient, walletChain, walletClient } from "./wallet";

export const NATIVE = "0x0000000000000000000000000000000000000000";
const PERMIT2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3" as Address;

const NO_PERMIT: Record<string, string> = FORK ? { "x-permit2-disabled": "true" } : {};

type Tx = { to: string; data: string; value?: string; gasLimit?: string };

export type Quote = {
  requestId: string;
  routing: string;
  quote: {
    input: { amount: string; token: string };
    output: { amount: string; token: string };
    priceImpact?: number;
    gasFeeUSD?: string;
    aggregatedOutputs?: { amount: string; recipient: string; bps?: number; feeType?: string }[];
    [key: string]: unknown;
  };
  permitData?: { domain: Record<string, unknown>; types: Record<string, unknown>; values: Record<string, unknown> } | null;
};

const post = async <T>(path: string, body: unknown, headers: Record<string, string> = {}): Promise<T> => {
  const res = await fetch(`/api/uniswap${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as T & { detail?: string; errorCode?: string };
  if (!res.ok) {
    if (res.status === 404) throw new Error("No Uniswap route for this token yet");
    throw new Error(data.detail ?? data.errorCode ?? `Uniswap ${res.status}`);
  }
  return data;
};

export class Reverted extends Error {
  constructor(readonly hash: Hex) {
    super(`Transaction reverted: ${hash}`);
  }
}

export const getQuote = async (tokenIn: string, tokenOut: string, amount: bigint, swapper: Address, noHooks = false) => {
  if (!walletChain().trades) throw new Error(`Trading on ${walletChain().name} is not open yet. Uniswap cannot route trades there`);
  return post<Quote>(
    "/quote",
    {
      type: "EXACT_INPUT",
      amount: amount.toString(),
      tokenIn,
      tokenOut,
      tokenInChainId: walletChain().id,
      tokenOutChainId: walletChain().id,
      swapper,
      autoSlippage: "DEFAULT",
      ...(noHooks ? { hooksOptions: "V4_NO_HOOKS" } : {}),
    },
    { ...NO_PERMIT, ...(tokenIn === NATIVE ? { "x-erc20eth-enabled": "true" } : {}) },
  );
};

const send = async (tx: Tx) => {
  const wallet = await walletClient();
  const hash = await wallet.sendTransaction({
    to: tx.to as Address,
    data: tx.data as Hex,
    value: BigInt(tx.value || "0"),
    ...(tx.gasLimit ? { gas: BigInt(tx.gasLimit) } : {}),
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Reverted(hash);
  return hash;
};

export const execute = async (q: Quote, swapper: Address, onStep: (step: string) => void) => {
  if (q.routing !== "CLASSIC") throw new Error(`Unsupported route ${q.routing}`);
  const tokenIn = q.quote.input.token;
  const amountIn = BigInt(q.quote.input.amount);

  if (tokenIn.toLowerCase() !== NATIVE) {
    const allowance = await publicClient.readContract({ address: tokenIn as Address, abi: erc20Abi, functionName: "allowance", args: [swapper, PERMIT2] });
    if (!FORK && allowance < amountIn) {
      onStep("approve Permit2");
      await send({ to: tokenIn, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [PERMIT2, maxUint256] }) });
    }
    const approval = await post<{ approval: Tx | null }>("/check_approval", {
      walletAddress: swapper,
      token: tokenIn,
      amount: amountIn.toString(),
      chainId: walletChain().id,
    }, NO_PERMIT);
    if (approval.approval?.to && approval.approval.data) {
      onStep("approve");
      await send(approval.approval);
    }
  }

  let signature: Hex | undefined;
  const permit = q.permitData;
  if (permit) {
    onStep("sign permit");
    const wallet = await walletClient();
    const { EIP712Domain: _domain, ...types } = permit.types as Record<string, { name: string; type: string }[]>;
    const primaryType = Object.keys(types).find(t => !Object.values(types).some(fields => fields.some(f => f.type === t || f.type === `${t}[]`)))!;
    signature = await (wallet.signTypedData as (args: unknown) => Promise<Hex>)({
      domain: permit.domain as never,
      types: types as never,
      primaryType: primaryType as never,
      message: permit.values as never,
    });
  }

  onStep("build swap");
  const { swap } = await post<{ swap: Tx }>("/swap", {
    quote: q.quote,
    ...(signature ? { signature, permitData: permit } : {}),
  }, NO_PERMIT);
  if (tokenIn.toLowerCase() === NATIVE && BigInt(swap.value || "0") !== amountIn) {
    throw new Error("Swap value does not match the quote");
  }
  onStep("confirm in wallet");
  return send(swap);
};
