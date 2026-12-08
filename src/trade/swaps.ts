import { decodeEventLog, parseAbiItem, toEventSelector, type Hex } from "viem";
import type { Candle, Pool, TokenInfo } from "./market";
import { EVM } from "./chains";

export const POOL_MANAGER = "0x498581fF718922c3f8e6A244956aF099B2652b2b";
export const V3_SWAP = parseAbiItem("event Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick)");
export const V4_SWAP = parseAbiItem("event Swap(bytes32 indexed id, address indexed sender, int128 amount0, int128 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick, uint24 fee)");
const V2_SWAP = parseAbiItem("event Swap(address indexed sender, uint256 amount0In, uint256 amount1In, uint256 amount0Out, uint256 amount1Out, address indexed to)");
export const ETH = "0x0000000000000000000000000000000000000000";
export const WETH = "0x4200000000000000000000000000000000000006";
export const USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const BLOCKS_PER_SECOND = 5;

const WETHS = Object.values(EVM).map(c => c.weth);
export const isEth = (t: TokenInfo) => ["ETH", "WETH"].includes(t.symbol.toUpperCase()) && (t.address === ETH || WETHS.includes(t.address));
const currency = (t: TokenInfo, pool: string) => (pool.length === 66 && t.symbol.toUpperCase() === "ETH" ? "0x0" : t.address);
export const isToken0 = (coin: TokenInfo, quote: TokenInfo, pool: string) => BigInt(currency(coin, pool)) < BigInt(currency(quote, pool));

export const sqrtPrice = (sqrt: bigint, baseIsToken0: boolean, baseDecimals: number, quoteDecimals: number) => {
  const ratio = (Number(sqrt) / 2 ** 96) ** 2;
  return (baseIsToken0 ? ratio : 1 / ratio) * 10 ** (baseDecimals - quoteDecimals);
};

export type RawLog = { topics: Hex[]; data: Hex; transactionHash: Hex; logIndex: Hex; blockNumber: Hex; blockTimestamp?: Hex; removed?: boolean };
export type Swap = { key: string; hash: string; order: number; ts: number; buy: boolean; price: number; base: number; quote: number };
export type Head = { block: number; ts: number };

export const swapFilter = (pool: Pool) => {
  if (pool.address.length === 66) return { address: POOL_MANAGER, topics: [toEventSelector(V4_SWAP), pool.address] };
  return { address: pool.address, topics: [toEventSelector(pool.dex.includes("v2") ? V2_SWAP : V3_SWAP)] };
};

export const readSwap = (pool: Pool, log: RawLog, head: Head): Swap | undefined => {
  const first = isToken0(pool.base, pool.quote, pool.address);
  const { decimals: bd } = pool.base;
  const { decimals: qd } = pool.quote;
  const pick = <T,>(a: T, b: T) => (first ? ([a, b] as const) : ([b, a] as const));
  const topics = log.topics as [Hex, ...Hex[]];
  let base: bigint;
  let quote: bigint;
  let sqrt: bigint | undefined;
  if (pool.address.length === 66) {
    const { args } = decodeEventLog({ abi: [V4_SWAP], topics, data: log.data });
    [base, quote] = pick(args.amount0, args.amount1);
    sqrt = args.sqrtPriceX96;
  } else if (pool.dex.includes("v2")) {
    const { args } = decodeEventLog({ abi: [V2_SWAP], topics, data: log.data });
    [base, quote] = pick(args.amount0Out - args.amount0In, args.amount1Out - args.amount1In);
  } else {
    const { args } = decodeEventLog({ abi: [V3_SWAP], topics, data: log.data });
    [base, quote] = pick(-args.amount0, -args.amount1);
    sqrt = args.sqrtPriceX96;
  }
  const baseAmount = Math.abs(Number(base)) / 10 ** bd;
  const quoteAmount = Math.abs(Number(quote)) / 10 ** qd;
  if (!baseAmount || !quoteAmount) return undefined;
  const block = Number(log.blockNumber);
  return {
    key: `${log.transactionHash}:${Number(log.logIndex)}`,
    hash: log.transactionHash,
    order: block * 10_000 + Number(log.logIndex),
    ts: log.blockTimestamp ? Number(log.blockTimestamp) : Math.round(head.ts - Math.max(0, head.block - block) / BLOCKS_PER_SECOND),
    buy: base > 0n,
    price: sqrt ? sqrtPrice(sqrt, first, bd, qd) : quoteAmount / baseAmount,
    base: baseAmount,
    quote: quoteAmount,
  };
};

export const countSince = (swaps: Swap[], since: number) => {
  const recent = swaps.filter(s => s.ts >= since);
  const buys = recent.filter(s => s.buy).length;
  return { buys, sells: recent.length - buys };
};

export const withSwaps = (candles: Candle[], seconds: number, swaps: Swap[], quoteUsd: number): Candle[] => {
  const out = [...candles];
  for (const s of swaps) {
    const t = Math.floor(s.ts / seconds) * seconds;
    const price = s.price * quoteUsd;
    const last = out.at(-1);
    if (last && t < last.t) continue;
    if (last?.t === t) out[out.length - 1] = { ...last, h: Math.max(last.h, price), l: Math.min(last.l, price), c: price };
    else {
      const o = last?.c ?? price;
      out.push({ t, o, h: Math.max(o, price), l: Math.min(o, price), c: price, v: 0 });
    }
  }
  return out;
};
