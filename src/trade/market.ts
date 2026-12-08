import { EVM, type EvmChain, type EvmKey } from "./chains";

export type TokenInfo = { address: string; symbol: string; name: string; decimals: number; image?: string };

export type Pool = {
  address: string;
  name: string;
  dex: string;
  base: TokenInfo;
  quote: TokenInfo;
  priceUsd: number;
  quoteUsd: number;
  change: Record<Frame, number>;
  volume: Record<Frame, number>;
  txns: Record<Frame, { buys: number; sells: number; buyers: number; sellers: number }>;
  volume24: number;
  liquidity: number;
  marketCap: number;
  buys5m: number;
  sells5m: number;
  createdAt: string;
};

export const FRAMES = ["m5", "h1", "h6", "h24"] as const;
export type Frame = (typeof FRAMES)[number];

export type Trade = {
  hash: string;
  kind: "buy" | "sell";
  usd: number;
  baseAmount: number;
  priceUsd: number;
  from: string;
  at: string;
  pool?: string;
};

type Resource = { id: string; type: string; attributes: Record<string, any>; relationships?: Record<string, { data: { id: string } }> };
type ListBody = { data: Resource[]; included?: Resource[] };

let source = (path: string) => fetch(`/api/market${path}`);
export const setMarketSource = (f: (path: string) => Promise<Response>) => {
  source = f;
};

const api = async <T>(path: string): Promise<T> => {
  const res = await source(path);
  if (!res.ok) throw new Error(`market data ${res.status}`);
  return res.json() as Promise<T>;
};

const INCLUDE = "include=base_token,quote_token,dex";

let net = "base";
let evm: EvmChain = EVM.base;
export const setMarketNetwork = (n: EvmKey | "hedera-testnet") => {
  if (n !== "hedera-testnet") evm = EVM[n];
  net = n === "hedera-testnet" ? n : EVM[n].gecko;
};
let scoped: (() => EvmKey | undefined) | undefined;
export const scopeMarket = (read: () => EvmKey | undefined) => {
  scoped = read;
};
const netNow = () => {
  const k = scoped?.();
  return k ? EVM[k].gecko : net;
};
const evmNow = () => {
  const k = scoped?.();
  return k ? EVM[k] : evm;
};
export const marketNetwork = () => netNow();
export const marketChain = () => evmNow();
export const onHederaNet = () => netNow() === "hedera-testnet";
export const explorer = (kind: "tx" | "token" | "address", id: string) =>
  onHederaNet() ? `https://hashscan.io/testnet/${kind === "tx" ? "transaction" : kind === "token" ? "token" : "account"}/${id}` : `${evmNow().explorer}/${kind}/${id}`;
export const explorerName = () => (onHederaNet() ? "hashscan" : evmNow().explorerName);
export const venue = () => (onHederaNet() ? "SaucerSwap pools on Hedera testnet" : `Uniswap pools on ${evmNow().name}`);
const dexes = () => (onHederaNet() ? ["saucerswap-v2"] : evmNow().dexes);

const token = (included: Map<string, Resource>, id: string | undefined): TokenInfo => {
  const t = id ? included.get(id) : undefined;
  return {
    address: (t?.attributes.address ?? "").toLowerCase(),
    symbol: t?.attributes.symbol ?? "?",
    name: (t?.attributes.name ?? "").replaceAll("&amp;", "&"),
    decimals: Number(t?.attributes.decimals ?? 18),
    image: t?.attributes.image_url && t.attributes.image_url !== "missing.png" ? t.attributes.image_url : undefined,
  };
};

const num = (v: unknown) => (v == null ? 0 : Number(v));

const per = <T,>(f: (frame: Frame) => T) => Object.fromEntries(FRAMES.map(k => [k, f(k)])) as Record<Frame, T>;

const toPools = (body: ListBody): Pool[] => {
  const included = new Map((body.included ?? []).map(r => [r.id, r]));
  return body.data
    .map(r => {
      const a = r.attributes;
      return {
        address: a.address.toLowerCase(),
        name: a.name,
        dex: r.relationships?.dex?.data.id ?? "",
        base: token(included, r.relationships?.base_token?.data.id),
        quote: token(included, r.relationships?.quote_token?.data.id),
        priceUsd: num(a.base_token_price_usd),
        quoteUsd: num(a.quote_token_price_usd),
        change: per(f => num(a.price_change_percentage?.[f])),
        volume: per(f => num(a.volume_usd?.[f])),
        txns: per(f => ({
          buys: num(a.transactions?.[f]?.buys),
          sells: num(a.transactions?.[f]?.sells),
          buyers: num(a.transactions?.[f]?.buyers),
          sellers: num(a.transactions?.[f]?.sellers),
        })),
        volume24: num(a.volume_usd?.h24),
        liquidity: num(a.reserve_in_usd),
        marketCap: num(a.market_cap_usd ?? a.fdv_usd),
        buys5m: num(a.transactions?.m5?.buys),
        sells5m: num(a.transactions?.m5?.sells),
        createdAt: a.pool_created_at,
      };
    })
    .filter(p => p.dex.startsWith("uniswap") || p.dex.startsWith("saucerswap"));
};

const settled = async (paths: string[]) => {
  const results = await Promise.allSettled(paths.map(path => api<ListBody>(path)));
  const ok = results.flatMap(r => (r.status === "fulfilled" ? [r.value] : []));
  if (!ok.length) {
    const failed = results.find(r => r.status === "rejected") as PromiseRejectedResult | undefined;
    throw failed?.reason ?? new Error("market data unavailable");
  }
  return ok.flatMap(toPools);
};

const PAGES = [1, 2, 3];

const STABLES = new Set(["USDC", "USDT", "DAI", "WETH", "ETH", "CBBTC", "USDBC"]);

const dexPools = async (sort: string) => {
  const pools = await settled(dexes().flatMap(dex => PAGES.map(page => `/networks/${netNow()}/dexes/${dex}/pools?${INCLUDE}&sort=${sort}&page=${page}`)));
  const seen = new Set<string>();
  return pools.filter(p => !STABLES.has(p.base.symbol.toUpperCase()) && !seen.has(p.address) && seen.add(p.address));
};

export const newPools = () => settled(PAGES.map(page => `/networks/${netNow()}/new_pools?${INCLUDE}&page=${page}`));

export const trendingPools = async () => (await dexPools("h24_tx_count_desc")).sort((a, b) => b.buys5m + b.sells5m - (a.buys5m + a.sells5m));

export const topPools = () => dexPools("h24_volume_usd_desc");

export const searchPools = async (query: string) =>
  toPools(await api<ListBody>(`/search/pools?query=${encodeURIComponent(query)}&network=${netNow()}&${INCLUDE}`));

export const poolsOfToken = async (address: string) => toPools(await api<ListBody>(`/networks/${netNow()}/tokens/${address}/pools?${INCLUDE}`));

export const poolByAddress = async (address: string) => {
  const body = await api<{ data: Resource; included?: Resource[] }>(`/networks/${netNow()}/pools/${address}?${INCLUDE}`);
  return toPools({ data: [body.data], included: body.included })[0] ?? null;
};

export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number };

export const poolCandles = async (address: string, timeframe: "minute" | "hour" | "day" = "minute", aggregate = 5, limit = 100, token = "base", filled = false): Promise<Candle[]> => {
  const body = await api<{ data: { attributes: { ohlcv_list: number[][] } } }>(
    `/networks/${netNow()}/pools/${address}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}&currency=usd&token=${token}${filled ? "&include_empty_intervals=true" : ""}`,
  );
  return body.data.attributes.ohlcv_list.map(([t, o, h, l, c, v]) => ({ t: t!, o: o!, h: h!, l: l!, c: c!, v: v! })).sort((a, b) => a.t - b.t);
};

export const poolTrades = async (address: string, baseAddress: string): Promise<Trade[]> => {
  const body = await api<{ data: Resource[] }>(`/networks/${netNow()}/pools/${address}/trades`);
  return body.data.map(r => {
    const a = r.attributes;
    const buy = a.kind === "buy";
    const baseIsTo = (a.to_token_address ?? "").toLowerCase() === baseAddress;
    return {
      hash: a.tx_hash,
      kind: buy ? "buy" : "sell",
      usd: num(a.volume_in_usd),
      baseAmount: num(baseIsTo ? a.to_token_amount : a.from_token_amount),
      priceUsd: num(buy ? a.price_to_in_usd : a.price_from_in_usd),
      from: (a.tx_from_address ?? "").toLowerCase(),
      at: a.block_timestamp,
    };
  });
};

export const poolLabel = (p: Pool) => `${p.quote.symbol} ${p.dex.match(/v\d/)?.[0] ?? ""}`.trim();

export const tokenTrades = async (pools: Pool[], baseAddress: string): Promise<Trade[]> => {
  const lists = await Promise.allSettled(pools.map(p => poolTrades(p.address, baseAddress).then(ts => ts.map(t => ({ ...t, pool: poolLabel(p) })))));
  const ok = lists.flatMap(l => (l.status === "fulfilled" ? [l.value] : []));
  if (!ok.length && lists[0]?.status === "rejected") throw lists[0].reason;
  return ok.flat().sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
};

export const tokenPrices = async (addresses: string[]) => {
  const prices: Record<string, number> = {};
  for (let i = 0; i < addresses.length; i += 30) {
    const { data } = await api<{ data: { attributes: { token_prices: Record<string, string | null> } } }>(`/simple/networks/${netNow()}/token_price/${addresses.slice(i, i + 30).join(",")}`);
    for (const [address, price] of Object.entries(data.attributes.token_prices)) prices[address.toLowerCase()] = num(price);
  }
  return prices;
};

export const tokenImages = async (addresses: string[], network: "base" | "hedera-testnet" = "base") => {
  const images: Record<string, string> = {};
  for (let i = 0; i < addresses.length; i += 30) {
    const { data } = await api<{ data: Resource[] }>(`/networks/${network}/tokens/multi/${addresses.slice(i, i + 30).join(",")}`);
    for (const { attributes: a } of data) if (a.image_url && a.image_url !== "missing.png") images[a.address.toLowerCase()] = a.image_url;
  }
  return images;
};

export const usd = (n: number) => {
  if (!n) return "$0";
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  return `$${n.toPrecision(3)}`;
};

export const priceText = (n: number) => (n >= 1e3 && n < 1e6 ? `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : usd(n));

export const ago = (iso: string) => {
  const s = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
};

export type TokenPool = Pool & { poolCount: number; top: Pool[] };

export const combine = (token: string, pools: Pool[]): TokenPool | null => {
  const own = pools.filter(p => p.base.address.toLowerCase() === token.toLowerCase());
  const ranked = [...own].sort((a, b) => b.liquidity - a.liquidity);
  const deepest = ranked[0];
  if (!deepest) return null;
  const sum = (f: (p: Pool) => number) => own.reduce((s, p) => s + f(p), 0);
  return {
    ...deepest,
    liquidity: sum(p => p.liquidity),
    volume24: sum(p => p.volume24),
    volume: per(f => sum(p => p.volume[f])),
    txns: per(f => ({
      buys: sum(p => p.txns[f].buys),
      sells: sum(p => p.txns[f].sells),
      buyers: sum(p => p.txns[f].buyers),
      sellers: sum(p => p.txns[f].sellers),
    })),
    buys5m: sum(p => p.buys5m),
    sells5m: sum(p => p.sells5m),
    createdAt: own.reduce((min, p) => (p.createdAt < min ? p.createdAt : min), deepest.createdAt),
    poolCount: own.length,
    top: ranked.slice(0, 3),
  };
};

export const tokenPool = async (token: string) => combine(token, await poolsOfToken(token.toLowerCase()));
