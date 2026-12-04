import type { Fill } from "./ledger";

export type Owner = { handle?: string; image?: string };
export type HouseAgent = { owner?: Owner; id: string; name: string; model: string; address: string; topic: string; budgetEth: number };

export type Entry = {
  kind: "decision" | "trade" | "mark" | "error";
  seq: number;
  ms: number;
  equityEth?: number;
  budgetEth?: number;
  dryRun?: boolean;
  positions?: { token: string; symbol: string; valueEth: number; pnlPct: number }[];
  action?: string;
  side?: "buy" | "sell";
  token?: string;
  symbol?: string;
  reason?: string;
  blocked?: string;
  signals?: Record<string, string>;
  strategy?: string;
  candle?: string;
  seconds?: number;
  detail?: string;
  spendEth?: number;
  exitEth?: number;
  pnlEth?: number;
  costEth?: number;
  ethUsd?: number;
  hash?: string;
  agent?: string;
  link?: { href: string; text: string };
};

export type TopicMessage = {
  sequence_number: number;
  consensus_timestamp: string;
  message: string;
  chunk_info?: { initial_transaction_id: { account_id: string; transaction_valid_start: string }; number: number; total: number } | null;
};

const KINDS = new Set(["decision", "trade", "mark", "error"]);

const bytes = (b64: string) => Uint8Array.from(atob(b64), c => c.charCodeAt(0));

const parse = (parts: TopicMessage[]): Entry | undefined => {
  try {
    const all = parts.flatMap(p => [...bytes(p.message)]);
    const body = JSON.parse(new TextDecoder().decode(new Uint8Array(all)));
    if (!body || !KINDS.has(body.kind)) return undefined;
    const first = parts[0]!;
    return { ...body, seq: first.sequence_number, ms: Number(first.consensus_timestamp) * 1000 };
  } catch {
    return undefined;
  }
};

export const decodeMessages = (messages: TopicMessage[]): Entry[] => {
  const groups = new Map<string, TopicMessage[]>();
  for (const m of messages) {
    const c = m.chunk_info;
    const key = c && c.total > 1 ? `${c.initial_transaction_id.account_id}@${c.initial_transaction_id.transaction_valid_start}` : String(m.sequence_number);
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }
  return [...groups.values()]
    .filter(g => g.length === (g[0]!.chunk_info?.total ?? 1))
    .map(g => parse([...g].sort((a, b) => (a.chunk_info?.number ?? 1) - (b.chunk_info?.number ?? 1))))
    .filter((e): e is Entry => e !== undefined)
    .sort((a, b) => a.seq - b.seq);
};

const HOUR = 3_600_000;
const YEAR_HOURS = 24 * 365;
export const MIN_HOURS = 24;

const hourlyReturns = (marks: { ms: number; equity: number }[]) => {
  if (!marks.length) return [];
  const closes: number[] = [];
  let i = 0;
  const end = marks[marks.length - 1]!.ms;
  for (let t = marks[0]!.ms; t <= end; t += HOUR) {
    while (i + 1 < marks.length && marks[i + 1]!.ms <= t) i++;
    closes.push(marks[i]!.equity);
  }
  return closes.slice(1).map((c, n) => (closes[n]! > 0 ? c / closes[n]! - 1 : 0));
};

const riskRatios = (returns: number[]) => {
  if (returns.length < MIN_HOURS) return {};
  const mean = returns.reduce((s, r) => s + r, 0) / returns.length;
  const sd = Math.sqrt(returns.reduce((s, r) => s + (r - mean) ** 2, 0) / (returns.length - 1));
  const down = Math.sqrt(returns.reduce((s, r) => s + Math.min(r, 0) ** 2, 0) / returns.length);
  const year = Math.sqrt(YEAR_HOURS);
  return { sharpe: sd > 0 ? (mean / sd) * year : undefined, sortino: down > 0 ? (mean / down) * year : undefined };
};

export type Status = "running" | "stopped" | "dry run" | "no record";

export type Stats = {
  status: Status;
  equityEth?: number;
  returnPct?: number;
  maxDrawdownPct?: number;
  sharpe?: number;
  sortino?: number;
  winRatePct?: number;
  trades: number;
  startedAt?: number;
  lastSeq?: number;
  strategy?: string;
  candle?: string;
  positions: NonNullable<Entry["positions"]>;
};

const STALE_MS = 10 * 60_000;

export const agentStats = (entries: Entry[], budgetEth: number, now = Date.now()): Stats => {
  const marks = entries.filter(e => e.kind === "mark" && typeof e.equityEth === "number");
  const live = marks.filter(e => !e.dryRun);
  const start = live.findIndex(e => e.equityEth! > 0);
  const funded = start < 0 ? [] : live.slice(start);
  const latest = entries[entries.length - 1];
  const status: Status = !latest ? "no record" : now - latest.ms > STALE_MS ? "stopped" : marks[marks.length - 1]?.dryRun ? "dry run" : "running";
  const trades = entries.filter(e => e.kind === "trade" && !e.dryRun && e.hash);
  const planned = marks[marks.length - 1];
  const plan = { strategy: planned?.strategy, candle: planned?.candle };
  if (!funded.length) return { status, trades: trades.length, positions: [], ...plan };

  const first = funded[0]!;
  const last = funded[funded.length - 1]!;
  const budget = last.budgetEth ?? budgetEth;
  let peak = 0;
  let drawdown = 0;
  for (const m of funded) {
    peak = Math.max(peak, m.equityEth!);
    drawdown = Math.min(drawdown, m.equityEth! / peak - 1);
  }
  const closed = trades.filter(t => t.side === "sell" && typeof t.pnlEth === "number");
  return {
    status,
    equityEth: last.equityEth,
    returnPct: budget > 0 ? ((last.equityEth! - first.equityEth!) / budget) * 100 : undefined,
    maxDrawdownPct: drawdown * 100,
    ...riskRatios(hourlyReturns(funded.map(m => ({ ms: m.ms, equity: m.equityEth! })))),
    winRatePct: closed.length ? (closed.filter(t => t.pnlEth! > 0).length / closed.length) * 100 : undefined,
    trades: trades.length,
    startedAt: first.ms,
    lastSeq: last.seq,
    positions: last.positions ?? [],
    ...plan,
  };
};

export const agentFills = (entries: Entry[]): Fill[] => {
  const fills: Fill[] = [];
  let ethUsd = 0;
  for (const e of entries) {
    if (e.ethUsd) ethUsd = e.ethUsd;
    if (e.kind !== "trade" || e.side !== "sell" || e.dryRun || !e.hash || typeof e.pnlEth !== "number" || !ethUsd) continue;
    const proceeds = e.exitEth ?? 0;
    fills.push({ ts: e.ms, symbol: e.symbol ?? "", token: e.token ?? "", hash: e.hash, costKnown: true, cost: e.costEth ?? proceeds - e.pnlEth, proceeds, pnl: e.pnlEth, gas: 0, ethUsd });
  }
  return fills;
};

export const rank = <T extends { stats: Stats }>(rows: T[]): T[] => [...rows].sort((a, b) => (b.stats.returnPct ?? -Infinity) - (a.stats.returnPct ?? -Infinity) || 0);

export const mirrorUrl = (network: string) => `https://${network === "mainnet" ? "mainnet" : "testnet"}.mirrornode.hedera.com`;

export const topicReader = (network: string, topic: string, get: (url: string) => Promise<Response> = url => fetch(url), stored?: () => Promise<TopicMessage[]>) => {
  const messages: TopicMessage[] = [];
  let running: Promise<Entry[]> | undefined;
  let seeded = !stored;
  const load = async () => {
    if (!seeded) {
      seeded = true;
      messages.push(...(await stored!().catch(() => [])));
    }
    let path: string | null = `/api/v1/topics/${topic}/messages?order=asc&limit=100&sequencenumber=gte:${(messages[messages.length - 1]?.sequence_number ?? 0) + 1}`;
    while (path) {
      const res = await get(`${mirrorUrl(network)}${path}`);
      if (!res.ok) throw new Error(`mirror node ${res.status}`);
      const body = (await res.json()) as { messages: TopicMessage[]; links?: { next?: string | null } };
      messages.push(...body.messages);
      path = body.messages.length ? (body.links?.next ?? null) : null;
    }
    return decodeMessages(messages);
  };
  return () => (running ??= load().finally(() => (running = undefined)));
};
