import { useEffect, useState } from "react";
import type { HederaTrade } from "../../worker/hedera";
import { ago } from "./market";
import { meApi } from "./sync";
import { Action, Field, Modal } from "./ui";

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
    <Modal title="Trade on Hedera" onClose={onClose}>
      {error && !trade ? <p className="text-bad">{error === "log in first" ? "Log in to see this trade." : error}</p> : null}
      {!trade && !error ? <p className="text-muted-foreground italic">loading</p> : null}
      {trade ? (
        <>
          <Field label="Trade" className="whitespace-normal!">
            {trade.side === "buy" ? <><span className="text-good">buy</span> {trade.symbol} with {trade.hbar} HBAR</> : <><span className="text-bad">sell</span> {trade.pct}% of {trade.symbol}</>}
          </Field>
          <Field label="Where">SaucerSwap, Hedera testnet</Field>
          <Field label="Token" fade>
            <a href={`${HASHSCAN}/token/${trade.tokenId}`} target="_blank" rel="noreferrer" className="hover:text-foreground">
              {trade.tokenId}
            </a>
          </Field>
          <Field label="Pays">the trenches agent account</Field>
          <Field label="From">{trade.app}</Field>
          <Field label="Proposed">{ago(new Date(trade.at).toISOString())} ago</Field>
          <p className="my-3 break-words">{trade.reason}</p>
          {status ? <p className={trade.status === "failed" || trade.status === "blocked" ? "text-bad" : ""}>{status}</p> : null}
          {trade.txId ? (
            <p>
              <a href={`${HASHSCAN}/transaction/${trade.txId}`} target="_blank" rel="noreferrer" className="text-brand hover:text-foreground">
                see it on HashScan
              </a>
            </p>
          ) : null}
          {error ? <p className="text-bad">{error}</p> : null}
          {!trade.answer ? (
            <>
              <p className="text-muted-foreground">The agent account trades it within its limits once you approve. Your reason goes on a Hedera topic.</p>
              <div className="mt-3 flex gap-3">
                <Action onClick={() => answer("approved")} disabled={busy}>approve</Action>
                <Action onClick={() => answer("rejected")} disabled={busy}>reject</Action>
              </div>
            </>
          ) : null}
        </>
      ) : null}
    </Modal>
  );
};
