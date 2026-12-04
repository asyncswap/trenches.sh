import { buildCandles } from "../src/trade/candles";
import type { Candle } from "../src/trade/market";
import { SAUCERSWAP_API, WHBAR } from "./hedera";

export const HEDERA_NET = "hedera-testnet";
export const HEDERA_DEX = "saucerswap-v2";
const MIRROR = "https://testnet.mirrornode.hedera.com/api/v1";
const SWAP = "0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67";
const FRAMES = { m5: 5 * 60, h1: 3600, h6: 6 * 3600, h24: 24 * 3600 } as const;

type ApiToken = { id: string; symbol: string; name: string; decimals: number; priceUsd: number; icon?: string | null };
type ApiPool = { contractId: string; tokenA: ApiToken; tokenB: ApiToken; fee: number; liquidity: string; amountA: string; amountB: string; sqrtRatioX96: string };

export const priceInHbar = (sqrtRatioX96: string, baseIsA: boolean, baseDecimals: number) => {
  const r = (Number(BigInt(sqrtRatioX96)) / 2 ** 96) ** 2;
  if (!(r > 0)) return 0;
  return (baseIsA ? r : 1 / r) * 10 ** (baseDecimals - 8);
};

export type Swap = { hash: string; at: number; buy: boolean; base: number; hbar: number; price: number; who: string };

type Market = {
  id: string;
  base: ApiToken;
  hbar: ApiToken;
  baseIsA: boolean;
  fee: number;
  hbarDepth: number;
  baseDepth: number;
  createdAt: string;
  supply: number;
  swaps: Swap[];
};

const memo = new Map<string, { at: number; value: Promise<unknown> }>();
const cached = <T,>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> => {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as Promise<T>;
  const value = load();
  memo.set(key, { at: Date.now(), value });
  value.catch(() => memo.delete(key));
  return value;
};

const getJson = async <T,>(url: string): Promise<T> => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return res.json() as Promise<T>;
};

const signed = (word: string) => {
  const n = BigInt(`0x${word}`);
  return n >= 1n << 255n ? n - (1n << 256n) : n;
};

export const decodeSwap = (log: { data: string; topics: string[]; timestamp: string; transaction_hash: string }, baseIsA: boolean, baseDecimals: number): Swap => {
  const data = log.data.slice(2);
  const a0 = signed(data.slice(0, 64));
  const a1 = signed(data.slice(64, 128));
  const [baseRaw, hbarRaw] = baseIsA ? [a0, a1] : [a1, a0];
  return {
    hash: log.transaction_hash,
    at: Math.floor(Number(log.timestamp) * 1000),
    buy: baseRaw < 0n,
    base: Math.abs(Number(baseRaw)) / 10 ** baseDecimals,
    hbar: Math.abs(Number(hbarRaw)) / 1e8,
    price: priceInHbar(BigInt(`0x${data.slice(128, 192)}`).toString(), baseIsA, baseDecimals),
    who: `0x${(log.topics[2] ?? "").slice(-40)}`,
  };
};

const swapsBetween = async (contract: string, baseIsA: boolean, decimals: number, from: number, to: number) => {
  let url: string | null = `${MIRROR}/contracts/${contract}/results/logs?order=desc&limit=100&topic0=${SWAP}&timestamp=gte:${from}&timestamp=lt:${to}`;
  const out: Swap[] = [];
  for (let page = 0; url && page < 5; page++) {
    const body: { logs: { data: string; topics: string[]; timestamp: string; transaction_hash: string }[]; links?: { next?: string | null } } = await getJson(url);
    out.push(...body.logs.map(l => decodeSwap(l, baseIsA, decimals)));
    url = body.links?.next ? `${new URL(MIRROR).origin}${body.links.next}` : null;
  }
  return out;
};

const swapsOf = (contract: string, baseIsA: boolean, decimals: number, ttlMs = 20_000) =>
  cached(`swaps:${contract}:${ttlMs}`, ttlMs, () => {
    const now = Math.floor(Date.now() / 1000);
    return swapsBetween(contract, baseIsA, decimals, now - FRAMES.h24, now + 60);
  });

const WEEK = 7 * 86_400;
const WEEKS = 3;

const historyOf = async (m: Market) => {
  const today = Math.floor(Date.now() / 1000 / FRAMES.h1) * FRAMES.h1 - FRAMES.h24 + FRAMES.h1;
  const older = await Promise.all(
    Array.from({ length: WEEKS }, (_, i) => today - i * WEEK).map(to => cached(`week:${m.id}:${to}`, FRAMES.h1 * 1000, () => swapsBetween(m.id, m.baseIsA, m.base.decimals, to - WEEK, to))),
  );
  return [...m.swaps.filter(s => s.at >= today * 1000), ...older.flat()].sort((a, b) => a.at - b.at);
};

const contractCreated = (contract: string) =>
  cached(`created:${contract}`, 86_400_000, async () => {
    const c = await getJson<{ created_timestamp: string }>(`${MIRROR}/contracts/${contract}`);
    return new Date(Number(c.created_timestamp) * 1000).toISOString();
  });

const tokenSupply = (id: string, decimals: number) =>
  cached(`supply:${id}`, 3_600_000, async () => {
    const t = await getJson<{ total_supply: string }>(`${MIRROR}/tokens/${id}`);
    return Number(t.total_supply) / 10 ** decimals;
  });

export const hederaMarkets = () =>
  cached("markets", 30_000, async () => {
    const pools = await getJson<ApiPool[]>(`${SAUCERSWAP_API}/v2/pools`);
    const paired = pools.filter(p => (p.tokenA.id === WHBAR) !== (p.tokenB.id === WHBAR) && BigInt(p.liquidity) > 0n);
    const settled = await Promise.allSettled(
      paired.map(async (p): Promise<Market> => {
        const baseIsA = p.tokenB.id === WHBAR;
        const hbar = baseIsA ? p.tokenB : p.tokenA;
        const raw = baseIsA ? p.tokenA : p.tokenB;
        const base = { ...raw, priceUsd: priceInHbar(p.sqrtRatioX96, baseIsA, raw.decimals) * hbar.priceUsd };
        const [swaps, createdAt, supply] = await Promise.all([
          swapsOf(p.contractId, baseIsA, base.decimals).catch(() => [] as Swap[]),
          contractCreated(p.contractId).catch(() => new Date(0).toISOString()),
          tokenSupply(base.id, base.decimals).catch(() => 0),
        ]);
        return {
          id: p.contractId,
          base,
          hbar,
          baseIsA,
          fee: p.fee,
          hbarDepth: Number(baseIsA ? p.amountB : p.amountA) / 1e8,
          baseDepth: Number(baseIsA ? p.amountA : p.amountB) / 10 ** base.decimals,
          createdAt,
          supply,
          swaps,
        };
      }),
    );
    return settled.flatMap(r => (r.status === "fulfilled" ? [r.value] : []));
  });

const evm = (id: string) => id;

const tokenResource = (t: ApiToken) => ({
  id: `${HEDERA_NET}_${t.id}`,
  type: "token",
  attributes: { address: evm(t.id), symbol: t.id === WHBAR ? "HBAR" : t.symbol.trim(), name: t.name.trim(), decimals: t.decimals, image_url: t.icon || null },
});

const frameStats = (m: Market, seconds: number, now: number) => {
  const inside = m.swaps.filter(s => now - s.at <= seconds * 1000);
  const buys = inside.filter(s => s.buy);
  const sells = inside.filter(s => !s.buy);
  const oldest = inside[inside.length - 1];
  const open = oldest ? oldest.hbar / oldest.base : 0;
  const close = m.base.priceUsd / m.hbar.priceUsd;
  return {
    volume: inside.reduce((n, s) => n + s.hbar, 0) * m.hbar.priceUsd,
    change: open > 0 && Number.isFinite(close) ? ((close - open) / open) * 100 : 0,
    txns: { buys: buys.length, sells: sells.length, buyers: new Set(buys.map(s => s.who)).size, sellers: new Set(sells.map(s => s.who)).size },
  };
};

const poolResource = (m: Market, now = Date.now()) => {
  const stats = Object.fromEntries(Object.entries(FRAMES).map(([k, s]) => [k, frameStats(m, s, now)])) as Record<keyof typeof FRAMES, ReturnType<typeof frameStats>>;
  const per = <T,>(f: (s: ReturnType<typeof frameStats>) => T) => Object.fromEntries(Object.entries(stats).map(([k, s]) => [k, f(s)]));
  return {
    id: `${HEDERA_NET}_${m.id}`,
    type: "pool",
    attributes: {
      address: m.id,
      name: `${m.base.symbol.trim()} / HBAR ${m.fee / 10_000}%`,
      base_token_price_usd: String(m.base.priceUsd),
      quote_token_price_usd: String(m.hbar.priceUsd),
      price_change_percentage: per(s => s.change.toFixed(2)),
      volume_usd: per(s => s.volume.toFixed(2)),
      transactions: per(s => s.txns),
      reserve_in_usd: (m.hbarDepth * m.hbar.priceUsd + m.baseDepth * m.base.priceUsd).toFixed(2),
      market_cap_usd: m.supply ? (m.supply * m.base.priceUsd).toFixed(2) : null,
      fdv_usd: m.supply ? (m.supply * m.base.priceUsd).toFixed(2) : null,
      pool_created_at: m.createdAt,
    },
    relationships: {
      base_token: { data: { id: `${HEDERA_NET}_${m.base.id}` } },
      quote_token: { data: { id: `${HEDERA_NET}_${m.hbar.id}` } },
      dex: { data: { id: HEDERA_DEX } },
    },
  };
};

const list = (markets: Market[]) => ({
  data: markets.map(m => poolResource(m)),
  included: [...new Map(markets.flatMap(m => [m.base, m.hbar]).map(t => [t.id, tokenResource(t)])).values()],
});

const SORTS: Record<string, (m: Market) => number> = {
  h24_tx_count_desc: m => m.swaps.length,
  h24_volume_usd_desc: m => m.swaps.reduce((n, s) => n + s.hbar, 0),
};

const candles = (m: Market, swaps: Swap[], seconds: number, limit: number) => {
  const buckets = new Map<number, number[]>();
  for (const s of swaps) {
    const t = Math.floor(s.at / 1000 / seconds) * seconds;
    const price = s.price * m.hbar.priceUsd;
    if (!Number.isFinite(price) || price <= 0) continue;
    const c = buckets.get(t);
    const usd = s.hbar * m.hbar.priceUsd;
    if (!c) buckets.set(t, [t, price, price, price, price, usd]);
    else (c[2] = Math.max(c[2]!, price), c[3] = Math.min(c[3]!, price), c[4] = price, c[5]! += usd);
  }
  return [...buckets.values()].sort((a, b) => b[0]! - a[0]!).slice(0, limit);
};

export const filledCandles = (swaps: Swap[], hbarUsd: number, seconds: number, limit: number, now = Date.now() / 1000): Candle[] =>
  buildCandles(
    swaps.filter(s => s.price > 0).map(s => ({ ts: s.at / 1000, price: s.price * hbarUsd, usd: s.hbar * hbarUsd })),
    seconds,
    now + seconds,
    limit,
  );

export const HEDERA_CANDLE = { size: "1h", seconds: 3600, count: 400 } as const;

export const hederaTokenCandles = async (tokenId: string) => {
  const m = (await hederaMarkets()).filter(x => x.base.id === tokenId).sort((a, b) => b.hbarDepth - a.hbarDepth)[0];
  if (!m) throw new Error("No SaucerSwap pool with HBAR for that token. Pick one from hedera_pools");
  return { pool: m.id, symbol: m.base.symbol.trim(), candles: filledCandles(await historyOf(m), m.hbar.priceUsd, HEDERA_CANDLE.seconds, HEDERA_CANDLE.count) };
};

const SECONDS = { minute: 60, hour: 3600, day: 86_400 } as const;

export const hederaGecko = async (path: string, search: string): Promise<Response> => {
  const params = new URLSearchParams(search);
  const json = (body: unknown) => Response.json(body, { headers: { "cache-control": "public, max-age=15" } });
  try {
    const markets = await hederaMarkets();
    const byId = (id: string) => markets.find(m => m.id === id);
    let match: RegExpMatchArray | null;
    if (path.startsWith("/search/pools")) {
      const q = (params.get("query") ?? "").trim().toLowerCase();
      return json(list(markets.filter(m => m.base.symbol.toLowerCase().includes(q) || m.base.name.toLowerCase().includes(q) || m.base.id === q || m.id === q)));
    }
    if ((match = path.match(/^\/simple\/networks\/[^/]+\/token_price\/(.+)$/))) {
      const prices: Record<string, string | null> = {};
      for (const id of match[1]!.split(",")) prices[id] = String(markets.find(m => m.base.id === id)?.base.priceUsd ?? (id === WHBAR ? markets[0]?.hbar.priceUsd : null) ?? null);
      return json({ data: { attributes: { token_prices: prices } } });
    }
    if (/^\/networks\/[^/]+\/dexes\/[^/]+\/pools$/.test(path)) {
      if (Number(params.get("page") ?? 1) > 1) return json({ data: [], included: [] });
      const score = SORTS[params.get("sort") ?? ""] ?? (m => m.hbarDepth);
      return json(list([...markets].sort((a, b) => score(b) - score(a))));
    }
    if (/^\/networks\/[^/]+\/new_pools$/.test(path)) {
      if (Number(params.get("page") ?? 1) > 1) return json({ data: [], included: [] });
      return json(list([...markets].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))));
    }
    if ((match = path.match(/^\/networks\/[^/]+\/tokens\/multi\/([^/]+)$/))) {
      const ids = match[1]!.split(",");
      return json({ data: list(markets).included.filter(t => ids.includes(t.attributes.address)) });
    }
    if ((match = path.match(/^\/networks\/[^/]+\/tokens\/([^/]+)\/pools$/))) return json(list(markets.filter(m => m.base.id === match![1])));
    if ((match = path.match(/^\/networks\/[^/]+\/pools\/([^/]+)\/trades$/))) {
      const m = byId(match[1]!);
      if (!m) return Response.json({ error: "pool not found" }, { status: 404 });
      const swaps = await swapsOf(m.id, m.baseIsA, m.base.decimals, 4_000).catch(() => m.swaps);
      return Response.json({
        data: swaps.slice(0, 100).map(s => {
          const price = (s.hbar / s.base) * m.hbar.priceUsd;
          return {
            id: s.hash,
            type: "trade",
            attributes: {
              tx_hash: s.hash,
              kind: s.buy ? "buy" : "sell",
              volume_in_usd: String(s.hbar * m.hbar.priceUsd),
              to_token_address: s.buy ? m.base.id : WHBAR,
              to_token_amount: String(s.buy ? s.base : s.hbar),
              from_token_amount: String(s.buy ? s.hbar : s.base),
              price_to_in_usd: String(price),
              price_from_in_usd: String(price),
              tx_from_address: s.who,
              block_timestamp: new Date(s.at).toISOString(),
            },
          };
        }),
      }, { headers: { "cache-control": "no-store" } });
    }
    if ((match = path.match(/^\/networks\/[^/]+\/pools\/([^/]+)\/ohlcv\/(minute|hour|day)$/))) {
      const m = byId(match[1]!);
      if (!m) return Response.json({ error: "pool not found" }, { status: 404 });
      const seconds = SECONDS[match[2] as keyof typeof SECONDS] * Number(params.get("aggregate") ?? 1);
      const limit = Math.min(1000, Number(params.get("limit") ?? 100));
      const swaps = await historyOf(m);
      const ohlcv_list =
        params.get("include_empty_intervals") === "true"
          ? filledCandles(swaps, m.hbar.priceUsd, seconds, limit).map(c => [c.t, c.o, c.h, c.l, c.c, c.v])
          : candles(m, swaps, seconds, limit);
      return json({ data: { attributes: { ohlcv_list } } });
    }
    if ((match = path.match(/^\/networks\/[^/]+\/pools\/([^/]+)$/))) {
      const m = byId(match[1]!);
      if (!m) return Response.json({ error: "pool not found" }, { status: 404 });
      return json({ data: poolResource(m), included: [tokenResource(m.base), tokenResource(m.hbar)] });
    }
    return Response.json({ error: "not found" }, { status: 404 });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
};
