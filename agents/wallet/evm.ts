import { createPublicClient, createWalletClient, encodeFunctionData, erc20Abi, formatEther, formatUnits, http, isAddressEqual, parseEther, type Address, type Hex, type LocalAccount } from "viem";
import { EVM, type EvmKey } from "../../src/trade/chains";
import { canSendAll, contractRisk } from "../../src/trade/contract";
import { readReceipt } from "../../src/trade/receipt";
import type { Moved } from "./profits";

export const ETH = "0x0000000000000000000000000000000000000000" as Address;
const MAX_IMPACT = 10;
export const MIN_PROFIT = parseEther("0.00001");

export type Swap = { to: string; data: string; value?: string; chainId?: number; gasLimit?: string };

export const checkSwap = (swap: Swap, side: "buy" | "sell", amount: bigint, key: EvmKey = "base") => {
  const c = EVM[key];
  if (!isAddressEqual(swap.to as Address, (side === "buy" ? c.buyRouter : c.sellProxy) as Address)) throw new Error("That swap does not go to Uniswap, so it was not sent");
  if ((swap.chainId ?? c.id) !== c.id) throw new Error(`That swap is not for ${c.name}, so it was not sent`);
  if (BigInt(swap.value || "0") !== (side === "buy" ? amount : 0n)) throw new Error("That swap spends a different amount, so it was not sent");
};

export const evmWallet = (account: LocalAccount, site: string, key: EvmKey, rpcUrl?: string) => {
  const c = EVM[key];
  const PROXY = c.sellProxy as Address;
  const GAS = parseEther(c.gasReserve);
  const L1_FEE = parseEther(c.l1Fee);
  const transport = http(rpcUrl || c.reads[0], { timeout: 20_000, retryCount: 3 });
  const chain = createPublicClient({ chain: c.viem, transport });
  const wallet = createWalletClient({ account, chain: c.viem, transport });

  const uniswap = async <T>(path: string, body: unknown, headers: Record<string, string>) => {
    const res = await fetch(`${site}/api/uniswap${path}`, { method: "POST", headers: { "content-type": "application/json", "x-permit2-disabled": "true", ...headers }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => ({}))) as T & { detail?: string; errorCode?: string };
    if (!res.ok) throw new Error(res.status === 404 ? "No Uniswap route for this token" : (data.detail ?? data.errorCode ?? `Uniswap ${res.status}`));
    return data;
  };

  const send = async (tx: { to: Address; data?: Hex; value?: bigint }) => {
    const hash = await wallet.sendTransaction(tx);
    const receipt = await chain.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`The transaction failed: ${hash}`);
    return hash;
  };

  const coin = async (token: Address) => {
    const read = { address: token, abi: erc20Abi } as const;
    const [balance, decimals, symbol] = await Promise.all([
      chain.readContract({ ...read, functionName: "balanceOf", args: [account.address] }),
      chain.readContract({ ...read, functionName: "decimals" }),
      chain.readContract({ ...read, functionName: "symbol" }),
    ]);
    return { token, balance, decimals, symbol: symbol.replace(/\p{Cc}/gu, "").slice(0, 40), amount: formatUnits(balance, decimals) };
  };

  const swap = async (side: "buy" | "sell", token: Address, amount: bigint) => {
    const headers: Record<string, string> = side === "buy" ? { "x-erc20eth-enabled": "true" } : {};
    const [tokenIn, tokenOut] = side === "buy" ? [ETH, token] : [token, ETH];
    const { quote, routing } = await uniswap<{ quote: { output: { amount: string }; priceImpact?: number }; routing: string }>(
      "/quote",
      { type: "EXACT_INPUT", amount: amount.toString(), tokenIn, tokenOut, tokenInChainId: c.id, tokenOutChainId: c.id, swapper: account.address, autoSlippage: "DEFAULT" },
      headers,
    );
    if (routing !== "CLASSIC") throw new Error(`Unsupported route ${routing}`);
    if (side === "buy" && (quote.priceImpact ?? 0) > MAX_IMPACT) throw new Error(`This buy would move the price ${quote.priceImpact}%. Try a smaller one`);
    const { swap: tx } = await uniswap<{ swap: Swap }>("/swap", { quote }, headers);
    if (!tx) throw new Error("Uniswap returned no transaction. Try again");
    checkSwap(tx, side, amount, key);
    return { hash: await send({ to: tx.to as Address, data: tx.data as Hex, value: BigInt(tx.value || "0") }), expected: BigInt(quote.output.amount) };
  };

  return {
    coin,
    eth: () => chain.getBalance({ address: account.address }),
    exit: async (token: Address) => {
      const held = await coin(token);
      const [risk, free] = await Promise.all([contractRisk(chain, token), canSendAll(chain, token, account.address, held.balance)]);
      return { held, risky: risk.acceptsAnyCall, free };
    },
    buy: async (token: Address, ethAmount: string) => {
      const amount = parseEther(ethAmount);
      const held = await chain.getBalance({ address: account.address });
      if (held < amount + GAS) throw new Error(`This wallet holds ${formatEther(held)} ETH, which does not cover the buy and gas. The user can top it up on trenches`);
      const risk = await contractRisk(chain, token);
      if (risk.acceptsAnyCall) throw new Error("This coin's code quietly accepts calls to functions it does not list, a way to hide owner controls such as blocking a wallet from selling. It was not bought");
      const before = await coin(token);
      const { hash } = await swap("buy", token, amount);
      const after = await coin(token);
      return { hash, symbol: before.symbol, got: `${formatUnits(after.balance - before.balance, before.decimals)} ${before.symbol}` };
    },
    sell: async (token: Address, percent: number) => {
      const held = await coin(token);
      const amount = (held.balance * BigInt(percent)) / 100n;
      if (amount <= 0n) throw new Error(`This wallet holds no ${held.symbol}`);
      const allowed = await chain.readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [account.address, PROXY] });
      if (allowed < amount) await send({ to: token, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [PROXY, amount] }) });
      const { hash, expected } = await swap("sell", token, amount);
      return { hash, symbol: held.symbol, got: `about ${formatEther(expected)} ETH` };
    },
    moved: async (side: "buy" | "sell", token: Address, hash: Hex): Promise<Moved> => {
      for (let tries = 4; ; tries--) {
        try {
          const read = await readReceipt(chain, side, token, account.address, hash);
          return { units: BigInt(read.tokens), money: side === "buy" ? BigInt(read.eth) + BigInt(read.gas) : BigInt(read.eth) - BigInt(read.gas) };
        } catch (e) {
          if (tries <= 1) throw e;
          await new Promise(done => setTimeout(done, 1_500));
        }
      }
    },
    sendProfit: async (to: Address, value: bigint) => ({ hash: await send({ to, value }), sent: `${formatEther(value)} ETH` }),
    sendBack: async (to: Address, token?: Address) => {
      if (token) {
        const held = await coin(token);
        if (!held.balance) throw new Error(`This wallet holds no ${held.symbol}`);
        return { hash: await send({ to: token, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to, held.balance] }) }), sent: `${held.amount} ${held.symbol}` };
      }
      const [held, fees, gas] = await Promise.all([chain.getBalance({ address: account.address }), chain.estimateFeesPerGas(), chain.estimateGas({ account: account.address, to, value: 1n })]);
      const value = held - (gas * fees.maxFeePerGas * 12n) / 10n - L1_FEE;
      if (value <= 0n) throw new Error("There is no ETH to send back");
      return { hash: await send({ to, value }), sent: `${formatEther(value)} ETH` };
    },
  };
};
