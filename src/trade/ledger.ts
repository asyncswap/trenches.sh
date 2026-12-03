import { useSyncExternalStore } from "react";
import type { LedgerTrade } from "./fills";
import { pushTrade } from "./sync";
import { FORK } from "./wallet";

export * from "./fills";

const PREFIX = FORK ? "trenches.ledger.fork." : "trenches.ledger.8453.";

const listeners = new Set<() => void>();
let all: LedgerTrade[] | undefined;
const changed = () => {
  all = undefined;
  listeners.forEach(l => l());
};

const read = (key: string): LedgerTrade[] => {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};

const keep = (t: LedgerTrade) => {
  const key = PREFIX + t.account.toLowerCase();
  const trades = read(key);
  if (trades.some(x => x.hash === t.hash)) return false;
  localStorage.setItem(key, JSON.stringify([...trades, t]));
  changed();
  return true;
};

export const saveTrade = (t: LedgerTrade) => {
  if (keep(t)) pushTrade(t);
};

export const mergeTrades = (list: LedgerTrade[]) => list.filter(keep).length;

export const loadTrades = () =>
  Object.keys(localStorage)
    .filter(k => k.startsWith(PREFIX))
    .flatMap(read);

export const useTrades = () =>
  useSyncExternalStore(
    l => {
      const onStorage = (e: StorageEvent) => (e.key === null || e.key.startsWith(PREFIX)) && changed();
      listeners.add(l);
      addEventListener("storage", onStorage);
      return () => {
        listeners.delete(l);
        removeEventListener("storage", onStorage);
      };
    },
    () => (all ??= loadTrades()),
  );
