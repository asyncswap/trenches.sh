import { fillUsd, openLots, toFills, type LedgerTrade } from "../src/trade/fills";
import type { Db } from "./store";

export type Card = {
  id: string;
  no: number;
  app: string;
  network: "base" | "hedera-testnet";
  side: "buy" | "sell";
  symbol: string;
  token: string;
  amount: string;
  reason: string;
  strategy: string | null;
  candle: string | null;
  ts: number;
  hash: string | null;
  result: string;
  profitUsd: number | null;
};

const SHOWN = 300;

type BaseRow = { id: string; app: string | null; side: "buy" | "sell"; symbol: string; token: string; amount: string; reason: string; strategy: string | null; candle: string | null; ts: number; hash: string; account: string };
type HederaRow = { id: string; app: string; side: "buy" | "sell"; symbol: string; token: string; hbar: number; pct: number | null; reason: string; ts: number; hash: string | null; received: string | null };

export const cardsOf = async (db: Db, user: string, chain: number): Promise<Card[]> => {
  const [ledger, approved, hedera] = await Promise.all([
    db.prepare("SELECT account, side, token, symbol, decimals, tokens, eth, gas, eth_usd AS ethUsd, ts, hash FROM trades WHERE user_id = ?1 AND chain = ?2 ORDER BY ts, block, rowid").bind(user, chain).all<LedgerTrade>(),
    db
      .prepare(
        "SELECT p.id, a.app, p.side, p.symbol, p.token, p.amount, p.reason, p.strategy, p.candle, t.ts, t.hash, t.account FROM trades t JOIN proposals p ON p.id = t.proposal_id AND p.user_id = t.user_id LEFT JOIN agents a ON a.id = p.agent_id WHERE t.user_id = ?1 AND t.chain = ?2",
      )
      .bind(user, chain)
      .all<BaseRow>(),
    db
      .prepare(
        "SELECT h.id, a.app, h.side, h.symbol, h.token_id AS token, h.hbar, h.pct, h.reason, COALESCE(h.answered_at, h.at) AS ts, h.tx_id AS hash, h.received FROM hedera_trades h JOIN agents a ON a.id = h.agent_id WHERE h.user_id = ?1 AND h.answer = 'approved' AND h.status = 'done'",
      )
      .bind(user)
      .all<HederaRow>(),
  ]);
  const fills = new Map(toFills(ledger.results).filter(f => f.costKnown).map(f => [f.hash, f]));
  const held = new Map(openLots(ledger.results).map(l => [`${l.account} ${l.token}`, l.openedAt]));
  const cards: Omit<Card, "no">[] = [
    ...approved.results.map(({ account, ...r }) => {
      const fill = fills.get(r.hash);
      return {
        ...r,
        app: r.app ?? "Other",
        network: "base" as const,
        amount: r.side === "buy" ? `${r.amount} ETH` : `${r.amount}%`,
        result: r.side === "buy" && r.ts >= (held.get(`${account} ${r.token}`) ?? Infinity) ? "holding" : "sold",
        profitUsd: fill ? fillUsd(fill) : null,
      };
    }),
    ...hedera.results.map(({ hbar, pct, received, ...r }) => ({
      ...r,
      network: "hedera-testnet" as const,
      amount: r.side === "buy" ? `${hbar} HBAR` : `${pct}%`,
      strategy: null,
      candle: null,
      result: r.side === "buy" ? "bought" : received ? `got ${received}` : "sold",
      profitUsd: null,
    })),
  ];
  return cards
    .sort((a, b) => a.ts - b.ts)
    .map((c, i) => ({ ...c, no: i + 1 }))
    .reverse()
    .slice(0, SHOWN);
};
