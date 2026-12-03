import { useSyncExternalStore } from "react";
import type { Entry } from "./board";
import { readPlan, type Plan } from "./plan";
import type { Proposal } from "./proposal";
import { pushDecisions, pushPlan } from "./sync";

const LOG = "trenches.chat";
const PLAN = "trenches.chatPlan";
const KEEP = 200;

const read = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
};

const listeners = new Set<() => void>();
let log: Entry[] | undefined;
let plan: Plan | undefined;
const getLog = () => (log ??= Array.isArray(read(LOG)) ? (read(LOG) as Entry[]) : []);
const getPlan = () => (plan ??= readPlan(read(PLAN)));
const subscribe = (l: () => void) => {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== LOG && e.key !== PLAN) return;
    log = plan = undefined;
    l();
  };
  listeners.add(l);
  addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    removeEventListener("storage", onStorage);
  };
};

export const useChatLog = () => useSyncExternalStore(subscribe, getLog);
export const useChatPlan = () => useSyncExternalStore(subscribe, getPlan);

const add = (entry: Omit<Entry, "seq" | "ms">) => {
  log = undefined;
  const next = { ...entry, seq: 0, ms: Date.now() } as Entry;
  log = [...getLog(), next].slice(-KEEP);
  localStorage.setItem(LOG, JSON.stringify(log));
  listeners.forEach(l => l());
  pushDecisions([next]);
};

export const chatEntries = () => getLog();
export const chatPlan = () => getPlan();

export const mergeChat = (entries: Entry[], saved: Plan | null) => {
  const seen = new Set(getLog().map(e => `${e.ms}${e.kind}`));
  if (!saved && entries.every(e => seen.has(`${e.ms}${e.kind}`))) return;
  const merged = [...getLog(), ...entries.filter(e => !seen.has(`${e.ms}${e.kind}`))].sort((a, b) => (a.ms ?? 0) - (b.ms ?? 0)).slice(-KEEP);
  log = merged;
  localStorage.setItem(LOG, JSON.stringify(merged));
  if (saved) {
    plan = readPlan(saved);
    localStorage.setItem(PLAN, JSON.stringify(plan));
  }
  listeners.forEach(l => l());
};

export const saveChatPlan = (change: Partial<Plan>) => {
  plan = { ...getPlan(), ...change };
  localStorage.setItem(PLAN, JSON.stringify(plan));
  listeners.forEach(l => l());
  pushPlan(plan);
};

export const recordAnswer = (p: Proposal, symbol: string, approved: boolean, agent?: string) =>
  add({ kind: "decision", action: p.side, symbol, reason: p.reason, strategy: p.strategy, candle: p.candle, ...(agent ? { agent } : {}), ...(approved ? {} : { blocked: "you said no" }) });

export const recordResult = (p: Proposal, symbol: string, result: { hash: string; eth: number } | { error: string }) =>
  "error" in result
    ? add({ kind: "error", symbol, detail: `${p.side} ${symbol} · ${result.error}` })
    : add({ kind: "trade", side: p.side, symbol, hash: result.hash, ...(p.side === "buy" ? { spendEth: result.eth } : { exitEth: result.eth }) });
