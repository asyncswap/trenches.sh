import { useSyncExternalStore } from "react";
import type { HederaTrade } from "../../worker/hedera";
import type { Entry } from "./board";
import { mergeChat } from "./chat";
import { loadTrades, mergeTrades, type LedgerTrade } from "./ledger";
import { pnlPop } from "./pop";
import { showPop } from "./Pops";
import { proposalLink, type Proposal } from "./proposal";
import { meApi, pushTrade } from "./sync";
import { walletClient } from "./wallet";

export type Connected = { id: string; app: string; client: string | null; created: number; seen: number | null; last: string | null; lastAt: number | null; hello: string | null; helloAt: number | null; wallet: string | null; walletOn: number };
export type Pending = Proposal & { id: string; symbol: string; app: string };
export type AgentLine = { at: number; app: string; text: string; error: string | null };
type Me = { agents: Connected[]; pending: Pending[]; wallets: string[]; decisions: Entry[]; log: AgentLine[]; hedera: HederaTrade[]; trades: LedgerTrade[]; names: Record<string, { name: string; live: boolean }>; ens: string | null };
type State = Me & { ready: boolean; error?: string };

const EVERY = 10_000;
const EVERY_LIVE = 3_000;
const NEW_FOR = 5 * 60_000;
export const ACTIVE_FOR = 10 * 60_000;
export const isActive = (a: { seen: number | null }, now = Date.now()) => !!a.seen && now - a.seen < ACTIVE_FOR;

const EMPTY: State = { agents: [], pending: [], wallets: [], decisions: [], log: [], hedera: [], trades: [], names: {}, ens: null, ready: false };
let state = EMPTY;
let turn = 0;
const listeners = new Set<() => void>();
const set = (next: State) => {
  state = next;
  listeners.forEach(l => l());
};

export const useConnections = () =>
  useSyncExternalStore(
    l => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );

export const refreshConnections = async () => {
  const mine = ++turn;
  try {
    const me = await meApi<Me>("/agents");
    if (mine !== turn) return;
    mergeChat(me.decisions, null);
    const sale = mergeTrades(me.trades ?? []).findLast(t => t.side === "sell" && Date.now() - t.ts < NEW_FOR);
    if (state.ready && sale) showPop(pnlPop(sale, loadTrades()));
    set({ ...me, ready: true });
  } catch (e) {
    if (mine === turn) set({ ...state, error: (e as Error).message });
  }
};

export const watchConnections = () => {
  refreshConnections();
  let checked = Date.now();
  const id = setInterval(() => {
    const live = state.agents.some(a => isActive(a) || (!a.helloAt && Date.now() - a.created < ACTIVE_FOR));
    if (document.visibilityState !== "visible" || Date.now() - checked < (live ? EVERY_LIVE : EVERY) - 100) return;
    checked = Date.now();
    refreshConnections();
  }, 1_000);
  return () => {
    clearInterval(id);
    turn++;
    set(EMPTY);
  };
};

export const addConnection = async (app: string) => {
  const made = await meApi<{ id: string; key: string }>("/agents", { method: "POST", body: JSON.stringify({ app }) });
  await refreshConnections();
  return made;
};

export const removeConnection = async (id: string) => {
  await meApi(`/agents/${id}`, { method: "DELETE" });
  await refreshConnections();
};

export const linkWallet = (id: string) => meApi<{ key: string }>(`/agents/${id}/wallet`, { method: "POST" });

export const pauseWallet = async (id: string, on: boolean) => {
  await meApi(`/agents/${id}/wallet`, { method: "PUT", body: JSON.stringify({ on }) });
  await refreshConnections();
};

export const answerPending = (id: string | undefined, answer: "approved" | "rejected") => {
  if (!id || !state.pending.some(p => p.id === id)) return;
  set({ ...state, pending: state.pending.filter(p => p.id !== id) });
  turn++;
  meApi("/proposals", { method: "POST", body: JSON.stringify({ id, answer }) })
    .catch(e => console.warn("proposal", (e as Error).message))
    .then(refreshConnections);
};

export const agentOf = (id?: string) => state.pending.find(p => p.id === id)?.app;
export const pendingLink = (p: Pending) => proposalLink(location.origin, { ...p, strategy: p.strategy ?? undefined, candle: p.candle ?? undefined });

export const proveWallet = async (account: string) => {
  const at = Date.now();
  const post = (extra = {}) => meApi<{ message?: string }>("/wallet", { method: "POST", body: JSON.stringify({ address: account, at, ...extra }) });
  const { message } = await post();
  if (message) await post({ signature: await (await walletClient()).signMessage({ message }) });
  loadTrades().filter(t => t.account === account.toLowerCase()).forEach(pushTrade);
  await refreshConnections();
};
