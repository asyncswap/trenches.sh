import { useEffect, useState } from "react";
import { parseEther, type Address } from "viem";
import { recordAnswer, recordResult, useChatPlan } from "./chat";
import { agentOf, answerPending, useConnections } from "./connections";
import { CardChart } from "./CardChart";
import { ethPriceUsd } from "./ethPrice";
import { ago, usd, type Pool } from "./market";
import { OLD_AFTER, readProposal, type Proposal } from "./proposal";
import { TradeCard } from "./TradeCard";
import { Action, Field, Modal, num, usePoll } from "./ui";
import { publicClient } from "./wallet";

const KEPT = "trenches.proposal";
const THIN = 50_000;

const take = () => {
  const fresh = readProposal(location.href);
  if (fresh) {
    sessionStorage.setItem(KEPT, location.href);
    history.replaceState(history.state, "", `${location.pathname}${location.search}`);
    return fresh;
  }
  const kept = sessionStorage.getItem(KEPT);
  const p = kept ? readProposal(kept) : undefined;
  return p && p.pool === new URLSearchParams(location.search).get("pool")?.toLowerCase() ? p : undefined;
};

export const useProposal = () => {
  const [proposal, setProposal] = useState(take);
  useEffect(() => {
    const onHash = () => {
      const next = take();
      if (next) setProposal(next);
    };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);
  const clear = () => {
    sessionStorage.removeItem(KEPT);
    setProposal(undefined);
  };
  const start = (link: string) => {
    sessionStorage.setItem(KEPT, link);
    setProposal(readProposal(link));
  };
  return [proposal, clear, start] as const;
};

type Result = { hash: string; eth: number } | { error: string } | void;

export const ProposalModal = ({
  proposal: p,
  pool,
  error,
  account,
  balances,
  onConnect,
  onApprove,
  onClose,
}: {
  proposal: Proposal;
  pool?: Pool;
  error?: string;
  account?: Address;
  balances: { eth: bigint; token: bigint } | null;
  onConnect: () => void;
  onApprove: (pool: Pool, amount: bigint) => Promise<Result>;
  onClose: () => void;
}) => {
  const { max } = useChatPlan();
  const price = usePoll(() => ethPriceUsd(publicClient), [], 60_000);
  const buy = p.side === "buy";
  const amount = buy ? parseEther(p.amount) : balances ? (balances.token * BigInt(p.amount)) / 100n : 0n;
  const symbol = pool?.base.symbol ?? "";
  const old = Date.now() - p.at > OLD_AFTER;
  const problem = buy && Number(p.amount) > Number(max) ? `This is over your limit of ${max} ETH a buy. Change the limit in Agents, or ask for a smaller trade.` : !account || !balances ? undefined : buy && balances.eth <= amount ? "You do not have enough ETH for this and gas." : !buy && amount === 0n ? `You hold no ${symbol}.` : undefined;
  const worth = buy ? (price.value ? Number(p.amount) * price.value : undefined) : pool && balances ? (Number(amount) / 10 ** pool.base.decimals) * pool.priceUsd : undefined;

  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  const { pending } = useConnections();
  const [agent, setAgent] = useState(() => agentOf(p.id));
  useEffect(() => {
    const app = agentOf(p.id);
    if (app) setAgent(app);
  }, [pending, p.id]);
  const [approved, setApproved] = useState(false);
  const approve = async () => {
    if (!pool || busy) return;
    if (!failed) {
      recordAnswer(p, symbol, true, agent);
      answerPending(p.id, "approved");
    }
    setBusy(true);
    setFailed(undefined);
    const r = await onApprove(pool, amount);
    setBusy(false);
    if (r) recordResult(p, symbol, r);
    if (r && "error" in r) setFailed(r.error);
    else if (r) {
      sessionStorage.removeItem(KEPT);
      setApproved(true);
    }
  };
  const reject = () => {
    recordAnswer(p, symbol, false, agent);
    answerPending(p.id, "rejected");
    onClose();
  };

  return (
    <Modal title="Trade from your chat" wide onClose={onClose}>
      {pool ? (
        <div className="grid gap-x-6 gap-y-4 pb-2 sm:grid-cols-[18rem_1fr]">
          <TradeCard
            big
            card={{ app: agent ?? "Your chat", side: p.side, symbol, address: pool.base.address, image: pool.base.image, amount: buy ? `${p.amount} ETH` : `${p.amount}%`, candle: p.candle, title: p.strategy ?? "AI picks", reason: p.reason }}
            chart={<CardChart pool={pool.address} symbol={symbol} strategy={p.strategy} candle={p.candle} />}
            stamp={approved ? "Approved" : undefined}
            left={<span className={old && !approved ? "text-bad" : ""}>{ago(new Date(p.at).toISOString())} ago</span>}
            right={worth === undefined ? null : <span>{usd(worth)}</span>}
          />
          <div className="flex min-w-0 flex-col">
            <Field label="Coin" fade>{pool.base.name}</Field>
            <Field label="Token" fade>{pool.base.address}</Field>
            <Field label="Price">${num(pool.priceUsd, 4)}</Field>
            <Field label="Liquidity" className={pool.liquidity < THIN ? "text-bad" : ""}>{usd(pool.liquidity)}</Field>
            <Field label="Wallet" fade>{account ?? "not connected"}</Field>
            {approved ? (
              <>
                <p className="my-3">
                  <span className="text-good">{buy ? `You bought ${symbol}.` : `You sold ${symbol}.`}</span>
                  {agent ? " This card is now in your profile." : ""}
                </p>
                <div>
                  <Action onClick={onClose}>Done</Action>
                </div>
              </>
            ) : (
              <>
                <div className="my-3 space-y-2">
                  {old ? <p className="text-bad">This is old, so the price may have moved. Ask your chat for a new one.</p> : null}
                  {pool.liquidity < THIN ? <p className="text-bad">This pool is thin. It may be hard to sell.</p> : null}
                  {problem ? <p className="text-bad">{problem}</p> : null}
                  {failed ? <p className="text-bad break-words">It did not go through: {failed}. You can approve it again for a fresh quote.</p> : null}
                  {busy ? <p className="text-muted-foreground italic">Trading. Confirm in your wallet.</p> : null}
                  <p className="text-muted-foreground">Only approve a trade your own chat proposed. You get a fresh quote when you approve.</p>
                </div>
                <div className="mt-auto flex flex-wrap gap-3 bg-background max-sm:sticky max-sm:-bottom-px max-sm:py-3">
                  {account ? (
                    <Action yes onClick={approve} disabled={busy || !balances || !!problem}>{failed ? "Try again" : buy ? "Approve buy" : "Approve sell"}</Action>
                  ) : (
                    <Action onClick={onConnect}>Connect wallet</Action>
                  )}
                  {failed ? null : <Action onClick={reject} disabled={busy}>Reject</Action>}
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        <p className={error ? "text-bad" : "text-muted-foreground italic"}>{error ?? "loading the pool"}</p>
      )}
    </Modal>
  );
};
