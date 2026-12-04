import { useEffect } from "react";
import type { Entry } from "./board";
import { chatEntries, chatPlan, mergeChat } from "./chat";
import { watchConnections } from "./connections";
import { loadTrades, mergeTrades, type LedgerTrade } from "./ledger";
import type { Plan } from "./plan";
import { meApi, pushDecisions, pushPlan, pushTrade, setSyncing } from "./sync";
import { FORK, identity, useWallet } from "./wallet";

type Me = { plan: Plan | null; decisions: Entry[]; trades: LedgerTrade[] };

export const useSync = () => {
  const { profile } = useWallet();
  const who = FORK ? "fork" : profile ? (profile.address ?? profile.name ?? "you") : undefined;
  useEffect(() => {
    if (!who) return setSyncing(false);
    let live = true;
    let stop: (() => void) | undefined;
    meApi<Me>("")
      .then(me => {
        if (!live) return;
        setSyncing(true);
        stop = watchConnections();
        if (profile) identity().then(token => meApi("/profile", { method: "POST", body: JSON.stringify({ handle: profile.handle, image: profile.image, wallet: profile.address, identity: token }) })).catch(() => {});
        const known = new Set(me.decisions.map(e => `${e.ms}${e.kind}`));
        const mine = chatEntries().filter(e => !known.has(`${e.ms}${e.kind}`));
        mergeChat(me.decisions, me.plan);
        mergeTrades(me.trades);
        pushDecisions(mine);
        if (!me.plan) pushPlan(chatPlan());
        const stored = new Set(me.trades.map(t => t.hash));
        loadTrades().filter(t => !stored.has(t.hash)).forEach(pushTrade);
      })
      .catch(e => console.warn("sync", (e as Error).message));
    return () => {
      live = false;
      stop?.();
      setSyncing(false);
    };
  }, [who, profile?.handle, profile?.image]);
};
