import { formatEther, formatUnits } from "viem";

export type LedgerTrade = {
  account: string;
  side: "buy" | "sell";
  token: string;
  symbol: string;
  decimals: number;
  tokens: string;
  eth: string;
  gas: string;
  ethUsd: number;
  ts: number;
  hash: string;
  proposal?: string;
  chain?: number;
};

export type Fill = {
  ts: number;
  symbol: string;
  token: string;
  hash: string;
  chain?: number;
  costKnown: boolean;
  cost: number;
  proceeds: number;
  pnl: number;
  gas: number;
  ethUsd: number;
  heldSecs?: number;
};

export type Lot = { account: string; token: string; symbol: string; qty: number; cost: number; gas: number; costUsd: number; openedAt: number };

export const toFills = (trades: LedgerTrade[]) => walk(trades).fills;
export const openLots = (trades: LedgerTrade[]) => walk(trades).open;

const walk = (trades: LedgerTrade[]) => {
  const open = new Map<string, Lot>();
  const fills: Fill[] = [];
  for (const t of [...trades].sort((a, b) => a.ts - b.ts)) {
    const key = `${t.chain ?? 8453}:${t.account}:${t.token}`.toLowerCase();
    const tokens = Number(formatUnits(BigInt(t.tokens), t.decimals));
    const eth = Number(formatEther(BigInt(t.eth)));
    const gas = Number(formatEther(BigInt(t.gas)));
    const basis = open.get(key);
    if (t.side === "buy") {
      open.set(key, { account: t.account, token: t.token, symbol: t.symbol, qty: (basis?.qty ?? 0) + tokens, cost: (basis?.cost ?? 0) + eth + gas, gas: (basis?.gas ?? 0) + gas, costUsd: (basis?.costUsd ?? 0) + eth * t.ethUsd, openedAt: basis?.openedAt ?? t.ts });
      continue;
    }
    const share = basis ? Math.min(1, tokens / basis.qty) : 0;
    const cost = basis ? basis.cost * share : 0;
    const buyGas = basis ? basis.gas * share : 0;
    fills.push({
      ts: t.ts,
      symbol: t.symbol,
      token: t.token,
      hash: t.hash,
      ...(t.chain ? { chain: t.chain } : {}),
      costKnown: !!basis,
      cost,
      proceeds: eth,
      pnl: basis ? eth - cost - gas : 0,
      gas: buyGas + gas,
      ethUsd: t.ethUsd,
      heldSecs: basis ? Math.max(0, Math.round((t.ts - basis.openedAt) / 1000)) : undefined,
    });
    if (!basis) continue;
    if (share > 1 - 1e-9) open.delete(key);
    else open.set(key, { ...basis, qty: basis.qty - tokens, cost: basis.cost - cost, gas: basis.gas - buyGas, costUsd: basis.costUsd * (1 - share) });
  }
  return { fills, open: [...open.values()] };
};

export const fillUsd = (f: Fill) => f.pnl * f.ethUsd;

export const summarise = (fills: Fill[]) => ({
  usd: fills.reduce((s, f) => s + fillUsd(f), 0),
  trades: fills.length,
  wins: fills.filter(f => f.costKnown && f.pnl > 0).length,
});

export const daysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
export const leadDays = (year: number, month: number) => (new Date(year, month, 1).getDay() + 6) % 7;

export const inMonth = (fills: Fill[], year: number, month: number) =>
  fills.filter(f => {
    const d = new Date(f.ts);
    return d.getFullYear() === year && d.getMonth() === month;
  });

export const since = (fills: Fill[], days: number, now = new Date()) => {
  if (!Number.isFinite(days)) return fills;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1)).getTime();
  return fills.filter(f => f.ts >= start);
};
