import { parseAbiItem, type Address, type Hex } from "viem";
import { buildCandles, type Tick } from "../src/trade/candles";
import { ethPriceUsd } from "../src/trade/ethPrice";
import { poolByAddress, type Candle, type TokenInfo } from "../src/trade/market";
import { BACKUP_RPC, clientFor, LOGS_RPC } from "./rpc";

const POOL_MANAGER = "0x498581fF718922c3f8e6A244956aF099B2652b2b";
const V3_SWAP = parseAbiItem("event Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick)");
const V4_SWAP = parseAbiItem("event Swap(bytes32 indexed id, address indexed sender, int128 amount0, int128 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick, uint24 fee)");
const BLOCKS_PER_SECOND = 5;
const CHUNK = 9_000;
const BACKUP_CHUNK = 1_000;
export const FAST_LIMIT = 240;
const KEEP_SECONDS = FAST_LIMIT * 30;

type Meta = { flipped: boolean; baseIsToken0: boolean; baseDecimals: number; quoteDecimals: number; quoteIsEth: boolean };
type Raw = { block: bigint; ts: number; price: number; quote: number };
type Feed = { meta: Meta; swaps: Raw[]; from: bigint; to: bigint };

const client = (url: string) => clientFor(url, BACKUP_RPC);

const ETH = new Set(["ETH", "WETH"]);

const currency = (t: TokenInfo, pool: string) => (pool.length === 66 && t.symbol.toUpperCase() === "ETH" ? "0x0" : t.address);

const load = async (pool: string): Promise<Meta> => {
  const p = await poolByAddress(pool);
  if (!p) throw new Error("pool not found");
  const flipped = p.base.symbol.toUpperCase() === "USDC" && ETH.has(p.quote.symbol.toUpperCase());
  const [coin, quote] = flipped ? [p.quote, p.base] : [p.base, p.quote];
  const quoteIsEth = ETH.has(quote.symbol.toUpperCase());
  if (!quoteIsEth && quote.symbol.toUpperCase() !== "USDC") throw new Error("candles under a minute need a pool against ETH or USDC");
  return { flipped, baseIsToken0: BigInt(currency(coin, pool)) < BigInt(currency(quote, pool)), baseDecimals: coin.decimals, quoteDecimals: quote.decimals, quoteIsEth };
};

const swapsIn = async (url: string, pool: string, meta: Meta, fromBlock: bigint, toBlock: bigint): Promise<Raw[]> => {
  const c = clientFor(url);
  const range = { fromBlock, toBlock };
  const logs =
    pool.length === 66 ? await c.getLogs({ address: POOL_MANAGER, event: V4_SWAP, args: { id: pool as Hex }, strict: true, ...range }) : await c.getLogs({ address: pool as Address, event: V3_SWAP, strict: true, ...range });
  return logs.map(l => {
    const ratio = (Number(l.args.sqrtPriceX96) / 2 ** 96) ** 2;
    const shift = 10 ** (meta.baseDecimals - meta.quoteDecimals);
    const amount = meta.baseIsToken0 ? l.args.amount1 : l.args.amount0;
    const ts = (l as unknown as { blockTimestamp?: Hex | bigint }).blockTimestamp;
    if (ts === undefined) throw new Error("the node sent no block times");
    return { block: l.blockNumber, ts: Number(ts), price: (meta.baseIsToken0 ? ratio : 1 / ratio) * shift, quote: Math.abs(Number(amount)) / 10 ** meta.quoteDecimals };
  });
};

const readIn = async (url: string, size: number, pool: string, meta: Meta, from: bigint, to: bigint) => {
  const parts: Promise<Raw[]>[] = [];
  for (let a = from; a <= to; a += BigInt(size)) parts.push(swapsIn(url, pool, meta, a, a + BigInt(size) - 1n < to ? a + BigInt(size) - 1n : to));
  return (await Promise.all(parts)).flat();
};

const read = (url: string, pool: string, meta: Meta, from: bigint, to: bigint) =>
  readIn(url, CHUNK, pool, meta, from, to).catch(first => readIn(BACKUP_RPC, BACKUP_CHUNK, pool, meta, from, to).catch(() => Promise.reject(first)));

const feeds = new Map<string, Feed>();
const running = new Map<string, Promise<unknown>>();

const refresh = async (url: string, pool: string, seconds: number) => {
  const head = await client(url).getBlock();
  const want = head.number - BigInt(seconds * FAST_LIMIT * BLOCKS_PER_SECOND);
  let feed = feeds.get(pool);
  if (!feed || feed.to < want) {
    const meta = feed?.meta ?? (await load(pool));
    feed = { meta, swaps: await read(url, pool, meta, want, head.number), from: want, to: head.number };
  } else {
    const older = want < feed.from ? await read(url, pool, feed.meta, want, feed.from - 1n) : [];
    const newer = head.number > feed.to ? await read(url, pool, feed.meta, feed.to + 1n, head.number) : [];
    feed = { ...feed, swaps: [...older, ...feed.swaps, ...newer], from: want < feed.from ? want : feed.from, to: head.number };
  }
  const oldest = head.number - BigInt(KEEP_SECONDS * BLOCKS_PER_SECOND);
  if (feed.from < oldest) feed = { ...feed, from: oldest, swaps: feed.swaps.filter(s => s.block >= oldest) };
  feeds.delete(pool);
  feeds.set(pool, feed);
  if (feeds.size > 40) feeds.delete(feeds.keys().next().value!);
  return { feed, now: Number(head.timestamp) };
};

let eth: { at: number; usd: number } | undefined;
const ethUsd = async (url: string) => {
  if (!eth || Date.now() - eth.at > 30_000) eth = { at: Date.now(), usd: await ethPriceUsd(client(url)) };
  return eth.usd;
};

export const regroup = (rows: number[][], seconds: number, limit: number): Candle[] => {
  const out = new Map<number, Candle>();
  for (const [t, o, h, l, c, v] of [...rows].sort((a, b) => a[0]! - b[0]!)) {
    const at = Math.floor(t! / seconds) * seconds;
    const was = out.get(at);
    out.set(at, was ? { ...was, h: Math.max(was.h, h!), l: Math.min(was.l, l!), c: c!, v: was.v + v! } : { t: at, o: o!, h: h!, l: l!, c: c!, v: v! });
  }
  return [...out.values()].slice(-limit);
};

export const delayedCandles = async (get: (path: string) => Promise<Response>, pool: string, seconds: number) => {
  const { flipped } = await load(pool);
  const step = seconds % 15 === 0 ? seconds : 1;
  const res = await get(`/networks/base/pools/${pool}/ohlcv/second?aggregate=${step}&limit=1000&currency=usd&token=${flipped ? "quote" : "base"}&include_empty_intervals=true`);
  if (!res.ok) throw new Error(`CoinGecko ${res.status}`);
  const rows = ((await res.json()) as { data?: { attributes?: { ohlcv_list?: number[][] } } }).data?.attributes?.ohlcv_list ?? [];
  if (!rows.length) throw new Error("no candles");
  const candles = regroup(rows, seconds, FAST_LIMIT);
  return { candles, behindSeconds: Math.max(0, Math.round(Date.now() / 1000 - candles.at(-1)!.t - seconds)) };
};

export const fastCandles = async (url: string | undefined, pool: string, seconds: number): Promise<Candle[]> => {
  const rpc = url || LOGS_RPC;
  const before = running.get(pool) ?? Promise.resolve();
  const next = before.catch(() => {}).then(() => refresh(rpc, pool, seconds));
  running.set(pool, next);
  const { feed, now } = await next.finally(() => running.get(pool) === next && running.delete(pool));
  const rate = feed.meta.quoteIsEth ? await ethUsd(rpc) : 1;
  const ticks: Tick[] = feed.swaps.map(s => ({ ts: s.ts, price: s.price * rate, usd: s.quote * rate }));
  return buildCandles(ticks, seconds, now, FAST_LIMIT);
};
