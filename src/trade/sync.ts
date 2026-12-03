import type { Entry } from "./board";
import type { LedgerTrade } from "./ledger";
import type { Plan } from "./plan";
import { accessToken } from "./wallet";

let on = false;
export const setSyncing = (v: boolean) => {
  on = v;
};

export const meApi = async <T,>(path: string, init?: RequestInit): Promise<T> => {
  const token = await accessToken();
  if (!token) throw new Error("log in first");
  const res = await fetch(`/api/me${path}`, { ...init, headers: { "content-type": "application/json", authorization: `Bearer ${token}`, ...init?.headers } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `storage ${res.status}`);
  return body as T;
};

const quiet = (p: Promise<unknown>) => p.catch(e => console.warn("sync", (e as Error).message));

export const pushDecisions = (decisions: Entry[]) => on && decisions.length && quiet(meApi("/decisions", { method: "POST", body: JSON.stringify({ decisions }) }));
export const pushPlan = (plan: Plan) => on && quiet(meApi("/plan", { method: "PUT", body: JSON.stringify({ plan }) }));
export const pushTrade = (trade: LedgerTrade) => on && quiet(meApi("/trades", { method: "POST", body: JSON.stringify({ trade }) }));
