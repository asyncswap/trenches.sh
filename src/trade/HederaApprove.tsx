import { useEffect, useState } from "react";
import type { HederaTrade } from "../../worker/hedera";
import { ago, tokenImages } from "./market";
import { meApi } from "./sync";
import { TradeCard } from "./TradeCard";
import { Action, Field, Modal, usePoll } from "./ui";

const HASHSCAN = "https://hashscan.io/testnet";
const ID = "hedera";

export const hederaIdOf = (href: string) => new URL(href).searchParams.get(ID);

export const clearHederaId = () => {
  const url = new URL(location.href);
  url.searchParams.delete(ID);
  history.replaceState(history.state, "", url);
};

const statusText = (t: HederaTrade) =>
  t.answer === "rejected"
    ? "You rejected it."
    : !t.answer
      ? undefined
      : !t.status
        ? "Approved. Waiting for the agent account to trade."
        : t.status === "running"
          ? "Trading on Hedera."
          : t.status === "done"
            ? `${t.side === "buy" ? "Bought" : "Sold"}${t.received ? (t.side === "buy" ? ` ${t.received} ${t.symbol}` : ` for ${t.received}`) : ""}.`
            : t.status === "simulated"
              ? "Checked but not sent: the agent is in dry run."
              : t.status === "blocked"
                ? `Blocked by a limit: ${t.error ?? ""}`
                : `It did not go through: ${t.error ?? "unknown error"}`;

export const HederaModal = ({ id, onClose }: { id: string; onClose: () => void }) => {
  const [trade, setTrade] = useState<HederaTrade>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const token = trade?.tokenId;
  const image = usePoll(async () => (token ? (await tokenImages([token], "hedera-testnet"))[token] : undefined), [token], 600_000).value;

  const load = () =>
    meApi<HederaTrade>(`/hedera/${id}`)
      .then(t => (setTrade(t), setError(undefined)))
      .catch(e => setError((e as Error).message));

  useEffect(() => {
    load();
  }, [id]);

  const waiting = trade?.answer === "approved" && (!trade.status || trade.status === "running");
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [waiting, id]);

  const answer = async (a: "approved" | "rejected") => {
    setBusy(true);
    await meApi("/hedera", { method: "POST", body: JSON.stringify({ id, answer: a }) }).catch(e => setError((e as Error).message));
    setBusy(false);
    load();
  };

  const status = trade && statusText(trade);
  return (
    <Modal title="Trade on Hedera" wide onClose={onClose}>
      {error && !trade ? <p className="text-bad">{error === "log in first" ? "Log in to see this trade." : error}</p> : null}
      {!trade && !error ? <p className="text-muted-foreground italic">loading</p> : null}
      {trade ? (
        <div className="grid gap-x-6 gap-y-4 pb-2 sm:grid-cols-[18rem_1fr]">
          <TradeCard
            big
            card={{ app: trade.app, side: trade.side, symbol: trade.symbol, address: trade.tokenId, image, amount: trade.side === "buy" ? `${trade.hbar} HBAR` : `${trade.pct}%`, title: "Hedera testnet", reason: trade.reason }}
            stamp={trade.answer === "approved" ? "Approved" : undefined}
            left={`${ago(new Date(trade.at).toISOString())} ago`}
          />
          <div className="flex min-w-0 flex-col">
            <Field label="Where">SaucerSwap</Field>
            <Field label="Token" fade>
              <a href={`${HASHSCAN}/token/${trade.tokenId}`} target="_blank" rel="noreferrer" className="hover:text-foreground">
                {trade.tokenId}
              </a>
            </Field>
            <Field label="Pays" className="whitespace-normal!">the trenches agent account</Field>
            <div className="my-3 space-y-2">
              {status ? <p className={trade.status === "failed" || trade.status === "blocked" ? "text-bad" : ""}>{status}</p> : null}
              {trade.status === "done" && trade.agent ? <p>This card is now in your profile.</p> : null}
              {trade.txId ? (
                <p>
                  <a href={`${HASHSCAN}/transaction/${trade.txId}`} target="_blank" rel="noreferrer" className="text-brand hover:text-foreground">
                    see it on HashScan
                  </a>
                </p>
              ) : null}
              {error ? <p className="text-bad">{error}</p> : null}
              {!trade.answer ? <p className="text-muted-foreground">The agent account trades it within its limits once you approve. Your reason goes on a Hedera topic.</p> : null}
            </div>
            {!trade.answer ? (
              <div className="mt-auto flex flex-wrap gap-3 bg-background max-sm:sticky max-sm:-bottom-px max-sm:py-3">
                <Action yes onClick={() => answer("approved")} disabled={busy}>{trade.side === "buy" ? "Approve buy" : "Approve sell"}</Action>
                <Action onClick={() => answer("rejected")} disabled={busy}>Reject</Action>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </Modal>
  );
};
