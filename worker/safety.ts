import { contractRisk, type ContractRisk } from "../src/trade/contract";
import { poolsOfToken, poolTrades, tokenPool, type Pool, type Trade } from "../src/trade/market";
import { chainNow, readerNow } from "./scope";

const TIMEOUT = 8_000;
const KEEP = 2 * 60_000;
const YOUNG = 7 * 24 * 60 * 60_000;
const EMPTY = new Set([`0x${"0".repeat(40)}`, `0x${"0".repeat(36)}dead`]);
const LOCKERS = new Set(["0xdd6e31a046b828cbbafb939c2a394629aff8bbdc"]);
const POOL_MANAGER = "0x498581ff718922c3f8e6a244956af099b2652b2b";

type Holder = { address: string; tag?: string; percent: string; is_locked: number; is_contract: number };
export type GoPlus = Record<string, unknown> & { dex?: { pair: string }[]; holders?: Holder[]; lp_holders?: Holder[] };
export type Honeypot = {
  simulationSuccess?: boolean;
  simulationError?: string;
  honeypotResult?: { isHoneypot: boolean };
  simulationResult?: { buyTax?: number; sellTax?: number };
  summary?: { flags?: { description?: string }[] };
};
export type Evidence = { goplus?: GoPlus; owners?: Holder[]; lpOwners?: Holder[]; pools?: string[]; tradable?: boolean; honeypot?: Honeypot; pool?: Pick<Pool, "createdAt" | "liquidity">; trades?: Pick<Trade, "kind" | "from">[]; contract?: ContractRisk };

const POWERS: Record<string, string> = {
  is_mintable: "more coins can be made",
  hidden_owner: "it has a hidden owner",
  can_take_back_ownership: "the owner can take control back",
  owner_change_balance: "the owner can change balances",
  transfer_pausable: "trading can be paused",
  slippage_modifiable: "the tax can be changed",
  is_blacklisted: "wallets can be blocked from trading",
  trading_cooldown: "there is a wait between trades",
  honeypot_with_same_creator: "its creator made scam coins before",
};

const yes = (v: unknown) => v !== undefined && v !== "" && Number(v) > 0;
const number = (v: unknown) => (v === undefined || v === null || v === "" || !Number.isFinite(Number(v)) ? undefined : Number(v));
const round = (n: number | undefined) => (n === undefined ? undefined : Math.round(n * 10) / 10);
const sum = (list: Holder[]) => list.reduce((s, h) => s + Number(h.percent) * 100, 0);
const most = (...list: (number | undefined)[]) => {
  const known = list.filter(n => n !== undefined);
  return known.length ? Math.max(...known) : undefined;
};

export const judge = ({ goplus: g, owners, lpOwners, pools: known = [], tradable, honeypot: h, pool, trades, contract }: Evidence, now = Date.now()) => {
  const tax = (side: "buy" | "sell") => {
    const read = number(g?.[`${side}_tax`]);
    return round(most(read === undefined ? undefined : read * 100, h?.simulationSuccess ? number(h.simulationResult?.[`${side}Tax`]) : undefined));
  };
  const [buyTax, sellTax] = [tax("buy"), tax("sell")];
  const pools = new Set([POOL_MANAGER, ...known, ...(g?.dex ?? []).map(d => d.pair.toLowerCase())]);
  const everyone = g?.holders?.length ? g.holders : (owners ?? []);
  const lp = g?.lp_holders?.length ? g.lp_holders : (lpOwners ?? []);
  const holders = everyone.filter(x => !x.is_locked && !EMPTY.has(x.address.toLowerCase()) && !pools.has(x.address.toLowerCase()));
  const listed = !!everyone.length;
  const faked = [...(g?.holders ?? []), ...(owners ?? [])].some(x => Number(x.percent) > 1.05);
  const [top, topTen] = listed && !faked ? [round(sum(holders.slice(0, 1))), round(sum(holders.slice(0, 10)))] : [];
  const locked = lp.length ? Math.min(100, round(sum(lp.filter(x => x.is_locked)))!) : undefined;
  const sellers = trades && new Set(trades.filter(t => t.kind === "sell").map(t => t.from)).size;
  const buyers = trades && new Set(trades.filter(t => t.kind === "buy").map(t => t.from)).size;
  const age = pool?.createdAt ? now - Date.parse(pool.createdAt) : undefined;
  const tested = h?.simulationSuccess === true;

  const flagged = h?.honeypotResult?.isHoneypot === true;
  const sells = tested && (sellers ?? 0) >= 20 && age !== undefined && age >= YOUNG;
  const young = age !== undefined && age < YOUNG;

  const danger = [
    ...(faked ? ["One wallet holds more coins than exist, so the owner can make coins and sell them"] : []),
    ...(h?.simulationSuccess === false ? ["A test buy and sale failed"] : []),
    ...((flagged && !sells) || yes(g?.is_honeypot) ? ["It looks like a coin you cannot sell"] : []),
    ...(yes(g?.cannot_sell_all) ? ["You cannot sell all of it"] : []),
    ...(yes(g?.cannot_buy) ? ["It cannot be bought"] : []),
    ...((sellTax ?? 0) >= 20 ? [`Selling costs ${sellTax}% tax`] : []),
    ...(sellers === 0 && (buyers ?? 0) >= 20 ? [`${buyers} wallets bought lately and none sold`] : []),
    ...(contract?.acceptsAnyCall ? ["Its code quietly accepts calls to functions it does not list, a way to hide owner controls such as blocking one wallet from selling"] : []),
    ...(young && contract?.hidden.length ? [`It is under a week old and its code has ${contract.hidden.length} functions a normal coin does not have (${contract.hidden.slice(0, 5).join(", ")}), which can block wallets from selling`] : []),
  ];
  const careful = [
    ...(flagged && sells ? [`One scanner says some wallets could not sell it, but ${sellers} sold lately`] : []),
    ...(age === undefined && contract?.hidden.length ? [`Its code has ${contract.hidden.length} functions a normal coin does not have, and its age is unknown`] : []),
    ...((buyTax ?? 0) > 5 ? [`Buying costs ${buyTax}% tax`] : []),
    ...((sellTax ?? 0) > 5 && (sellTax ?? 0) < 20 ? [`Selling costs ${sellTax}% tax`] : []),
    ...((top ?? 0) > 10 ? [`One wallet or contract holds ${top}% of it`] : []),
    ...((topTen ?? 0) > 50 ? [`The 10 biggest holders have ${topTen}%`] : []),
    ...(locked !== undefined && locked < 50 && age !== undefined && age < YOUNG ? ["The pool is under a week old and its liquidity is not locked, so it can be pulled"] : []),
    ...(g?.is_open_source === "0" && g.holders?.length ? ["Its code is not public"] : []),
    ...Object.entries(POWERS).flatMap(([key, says]) => (yes(g?.[key]) ? [says[0]!.toUpperCase() + says.slice(1)] : [])),
  ];
  const unknown = [
    ...(tradable === undefined ? ["if Uniswap can trade it"] : []),
    ...(tested || (sellers ?? 0) >= 5 ? [] : ["if it can be sold"]),
    ...(listed ? [] : ["who holds it"]),
    ...(contract ? [] : ["what its code can do"]),
    ...(locked === undefined ? ["if the liquidity is locked"] : []),
    ...(g && number(g.sell_tax) !== undefined ? [] : tested ? [] : ["the tax"]),
  ];
  const verdict = danger.length ? "danger" : tradable === false ? "cannot trade" : careful.length ? "careful" : unknown.length ? "not sure" : "no problem found";
  return {
    verdict,
    why: [...(tradable === false ? ["Uniswap has no route for this coin, so it cannot be traded here"] : []), ...danger, ...careful],
    ...(unknown.length ? { couldNotCheck: unknown } : {}),
    testSale: h ? (tested ? "worked" : "failed") : "not possible for this coin",
    ...(buyTax === undefined ? {} : { buyTaxPercent: buyTax }),
    ...(sellTax === undefined ? {} : { sellTaxPercent: sellTax }),
    ...(listed && !faked ? { ...(number(g?.holder_count) ? { holders: number(g?.holder_count) } : {}), biggestHolderPercent: top, tenBiggestHoldersPercent: topTen } : {}),
    ...(locked === undefined ? {} : { liquidityLockedPercent: locked }),
    ...(sellers === undefined ? {} : { walletsThatBoughtLately: buyers, walletsThatSoldLately: sellers }),
    ...(age === undefined ? {} : { poolAgeHours: round(age / 3_600_000) }),
    next:
      verdict === "danger"
        ? "Do not buy it. Call report_skip with the reason."
        : verdict === "cannot trade"
          ? "Skip it and do not ask for a price. Call report_skip with the reason."
          : verdict === "no problem found"
            ? "Nothing bad showed up, but this is not a promise. The price can still crash."
            : "It can still go wrong. Tell the user what you found. If you buy, keep it small.",
  };
};

const read = async (url: string) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT), headers: { accept: "application/json" } });
  return res.ok ? res.json() : undefined;
};

const fromGoPlus = async (token: string) => {
  const body = (await read(`https://api.gopluslabs.io/api/v1/token_security/${chainNow().id}?contract_addresses=${token}`)) as { code?: number; result?: Record<string, GoPlus> | null } | undefined;
  return body?.code === 1 ? Object.values(body.result ?? {})[0] : undefined;
};
const fromHoneypot = async (token: string) => {
  const body = (await read(`https://api.honeypot.is/v2/IsHoneypot?address=${token}&chainID=${chainNow().id}`)) as Honeypot | undefined;
  return typeof body?.simulationSuccess === "boolean" ? body : undefined;
};

const holdersOf = async (token: string): Promise<Holder[] | undefined> => {
  const body = (await read(`https://api.honeypot.is/v1/TopHolders?address=${token}&chainID=${chainNow().id}`)) as { totalSupply?: string; holders?: { address: string; balance: string }[] } | undefined;
  const supply = Number(body?.totalSupply);
  if (!(supply > 0) || !body?.holders?.length) return undefined;
  return body.holders.map(x => {
    const address = x.address.toLowerCase();
    return { address, percent: String(Number(x.balance) / supply), is_contract: 0, is_locked: EMPTY.has(address) || LOCKERS.has(address) ? 1 : 0 };
  });
};

const kept = new Map<string, { at: number; answer: ReturnType<typeof judge> }>();

export const checkCoin = async (address: string, canTrade: (token: string) => Promise<boolean>, now = Date.now()) => {
  const token = address.toLowerCase();
  const last = kept.get(token);
  if (last && now - last.at < KEEP) return last.answer;
  const quiet = () => undefined;
  const pools = poolsOfToken(token).catch(quiet);
  const pool = pools.then(() => tokenPool(token)).then(p => p ?? undefined, quiet);
  const lp = pool.then(p => (p?.address.length === 42 && p.dex.includes("v2") ? holdersOf(p.address) : undefined)).catch(quiet);
  const [tradable, goplus, honeypot, owners, lpOwners, all, p, trades, contract] = await Promise.all([
    canTrade(token).catch(quiet),
    fromGoPlus(token).catch(quiet), fromHoneypot(token).catch(quiet),
    holdersOf(token).catch(quiet),
    lp,
    pools,
    pool,
    pool.then(p => (p ? poolTrades(p.address, token) : undefined)).catch(quiet),
    contractRisk(readerNow(), token as `0x${string}`).catch(quiet),
  ]);
  if (!goplus && !honeypot && !trades) throw new Error("Could not check that coin right now. Try again in a minute, and do not buy it before that");
  const answer = judge({ goplus, owners, lpOwners, pools: all?.map(x => x.address.toLowerCase()), tradable, honeypot, pool: p, trades, contract }, now);
  if (tradable !== undefined && (goplus || (owners && honeypot))) {
    kept.set(token, { at: now, answer });
    if (kept.size > 500) kept.delete(kept.keys().next().value!);
  }
  return answer;
};
