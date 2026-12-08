import { useSyncExternalStore } from "react";
import type { LedgerTrade } from "./fills";
import { pushTrade } from "./sync";
import { EVM_KEYS, EVM } from "./chains";
import { FORK, walletChain } from "./wallet";

export * from "./fills";

const prefixOf = (chain: number) => (FORK && chain === 8453 ? "trenches.ledger.fork." : `trenches.ledger.${chain}.`);
const prefix = () => prefixOf(walletChain().id);

const listeners = new Set<() => void>();
let all: { prefix: string; trades: LedgerTrade[] } | undefined;
let every: LedgerTrade[] | undefined;
const changed = () => {
  all = undefined;
  every = undefined;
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
  const key = prefixOf(t.chain ?? 8453) + t.account.toLowerCase();
  const trades = read(key);
  if (trades.some(x => x.hash === t.hash)) return false;
  localStorage.setItem(key, JSON.stringify([...trades, t]));
  changed();
  return true;
};

export const saveTrade = (t: LedgerTrade) => {
  if (keep(t)) pushTrade(t);
};

export const mergeTrades = (list: LedgerTrade[]) => list.filter(keep);

export const loadTrades = () =>
  Object.keys(localStorage)
    .filter(k => k.startsWith(prefix()))
    .flatMap(read);

export const useTrades = () =>
  useSyncExternalStore(
    l => {
      const onStorage = (e: StorageEvent) => (e.key === null || e.key.startsWith(prefix())) && changed();
      listeners.add(l);
      addEventListener("storage", onStorage);
      return () => {
        listeners.delete(l);
        removeEventListener("storage", onStorage);
      };
    },
    () => (all?.prefix === prefix() ? all : (all = { prefix: prefix(), trades: loadTrades() })).trades,
  );

const prefixes = () => EVM_KEYS.map(k => prefixOf(EVM[k].id));

export const loadAllTrades = () =>
  Object.keys(localStorage)
    .filter(k => prefixes().some(p => k.startsWith(p)))
    .flatMap(read);

export const useAllTrades = () =>
  useSyncExternalStore(
    l => {
      const onStorage = (e: StorageEvent) => (e.key === null || e.key.startsWith("trenches.ledger.")) && changed();
      listeners.add(l);
      addEventListener("storage", onStorage);
      return () => {
        listeners.delete(l);
        removeEventListener("storage", onStorage);
      };
    },
    () => (every ??= loadAllTrades()),
  );
