import { fillUsd, toFills, type LedgerTrade } from "./fills";

export type PnlPop = { text: string; good: boolean };

const dollars = (n: number) => (n >= 100 ? Math.round(n).toLocaleString("en-US") : n >= 0.01 || !n ? n.toFixed(2) : n.toFixed(4));

export const signedUsd = (usd: number) => `${usd < 0 ? "−" : "+"}$${dollars(Math.abs(usd))}`;

export const pnlPop = (sale: LedgerTrade, ledger: LedgerTrade[]): PnlPop | undefined => {
  const same = ledger.filter(t => t.account === sale.account && t.token === sale.token);
  const fill = toFills(same).find(f => f.hash === sale.hash);
  if (!fill?.costKnown) return undefined;
  const usd = fillUsd(fill);
  return { text: signedUsd(usd), good: usd >= 0 };
};
