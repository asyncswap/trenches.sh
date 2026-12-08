import { useState } from "react";
import type { BoardMember } from "../../worker/store";
import type { Trader } from "../../worker/agents";
import { isActive, useConnections, type Connected, type Pending } from "./connections";
import { useChatLog } from "./chat";
import { EnsName } from "./EnsName";
import { bestPool } from "./ethPool";
import { ago, poolsOfToken, tokenPrices, usd, type Pool } from "./market";
import { withHedera } from "./hederaTrades";
import { Mascot } from "./Mascot";
import { OFF, type Plan } from "./plan";
import { AgentLogo } from "./TradeCard";
import { Field, Key, Modal, num, pct, tone, usePoll } from "./ui";
import { Live, Stream, useFresh } from "./stream";
import { lookingAt } from "./watching";

const when = (ms: number) => ago(new Date(ms).toISOString());
const decisionKey = (e: { ms: number; action?: string }) => `${e.ms}${e.action}`;
const signed = (n: number) => `${n >= 0 ? "+" : "-"}${usd(Math.abs(n))}`;

const HOLDS = "grid grid-cols-[minmax(4rem,1fr)_6rem_6rem_6rem_5rem] gap-3";
const TRADES = "grid grid-cols-[2.5rem_2.5rem_minmax(4rem,1fr)_6rem_5rem_9rem_4.5rem] gap-3";
const Head = ({ cols, names }: { cols: string; names: string[] }) => (
  <div className={`${cols} text-sky-400`}>
    {names.map(n => (
      <span key={n}>{n}</span>
    ))}
  </div>
);

const load = async (key: string): Promise<Trader> => {
  if (!key) return { profitUsd: null, holds: [], trades: [] };
  const res = await fetch(`/api/trader?key=${key}`);
  const body = await res.json();
  if (!res.ok) throw new Error(body.error);
  return body;
};

const Coin = ({ symbol, token, onOpen }: { symbol: string; token: string; onOpen: (p: Pool) => void }) => {
  const [state, setState] = useState<"finding" | "no pool found" | "could not load">();
  const find = () => {
    setState("finding");
    poolsOfToken(token)
      .then(pools => {
        const pool = bestPool(pools, token);
        if (pool) onOpen(pool);
        else setState("no pool found");
      })
      .catch(() => setState("could not load"));
  };
  return (
    <button type="button" onClick={find} disabled={state === "finding"} title={`Trade ${symbol}`} className="fade-x overflow-hidden text-left whitespace-nowrap text-sky-400 hover:text-foreground">
      {symbol} {state ? <span role="status" className="text-muted-foreground">{state}</span> : null}
    </button>
  );
};

type Own = { title?: string; plan?: Plan; others?: Connected[]; onPick?: (id: string) => void; onAgents?: () => void };

export const TraderModal = ({ m, title, plan, others = [], onPick, onAgents, onCoin, onPending, onClose }: Own & { m: BoardMember; onCoin: (p: Pool) => void; onPending: (p: Pending) => void; onClose: () => void }) => {
  const { value, error } = usePoll(() => load(m.key), [m.key], 15_000);
  const tokens = [...new Set(value?.holds.map(h => h.token))].sort().join();
  const prices = usePoll(() => (tokens ? tokenPrices(tokens.split(",")) : Promise.resolve({} as Record<string, number>)), [tokens], 30_000).value;
  const priced = value?.holds.filter(h => prices?.[h.token] && h.paidUsd) ?? [];
  const open = priced.length ? priced.reduce((s, h) => s + prices![h.token]! * h.amount - h.paidUsd, 0) : undefined;
  const { agents, pending, hedera, log: steps } = useConnections();
  const log = withHedera(useChatLog(), hedera);
  const agent = agents.find(a => a.id === m.id);
  const mine = !!agent;
  const waiting = agent ? pending.filter(p => p.app === agent.app) : [];
  const asked = agent ? hedera.filter(t => t.agent === agent.id && !t.answer) : [];
  const coins = agent ? lookingAt(steps, agent.app) : [];
  const decisions = mine ? log.filter(e => e.kind === "decision" && e.agent === m.agent).slice(-20).reverse() : [];
  const fresh = useFresh(decisions.map(decisionKey));
  return (
    <Modal wide title={title ?? (m.handle ? `@${m.handle}` : (m.wallet ?? "anon"))} onClose={onClose}>
      {others.length > 1 ? (
        <div className="mb-3 flex flex-wrap gap-x-4">
          {others.map(a => (
            <button key={a.id} type="button" onClick={() => onPick?.(a.id)} aria-pressed={a.id === m.id} className={`flex items-center gap-1.5 ${a.id === m.id ? "text-foreground underline underline-offset-4" : "text-muted-foreground hover:text-foreground"}`}>
              <AgentLogo app={a.app} className="size-4" />
              {a.app}
            </button>
          ))}
        </div>
      ) : null}
      <Mascot app={m.agent} className="mt-1 mb-4 h-12" />
      {m.ens ? (
        <Field label="ENS name" fade>
          <EnsName name={m.ens} />
        </Field>
      ) : null}
      <div className="grid gap-x-8 sm:grid-cols-2">
        <Field label="Agent">{m.agent ?? (m.trades ? "by hand" : "—")}</Field>
        <Field label="Status" className={m.seen && isActive(m) ? "text-good" : ""}>{m.seen ? `${isActive(m) ? "active" : "quiet"} ${when(m.seen)} ago` : "—"}</Field>
        <Field label="Profit" className={value?.profitUsd == null ? "" : tone(value.profitUsd)}>{value?.profitUsd == null ? "—" : signed(value.profitUsd)}</Field>
        <Field label="Still open" className={open === undefined ? "" : tone(open)}>{open === undefined ? "—" : signed(open)}</Field>
        <Field label="Return" className={m.returnPct === null ? "" : tone(m.returnPct)}>{m.returnPct === null ? "—" : pct(m.returnPct)}</Field>
        <Field label="Wins">{m.winRatePct === null ? "—" : m.sells ? `${m.winRatePct.toFixed(0)}% ${m.wins ?? 0}/${m.sells} trades` : `${m.winRatePct.toFixed(0)}%`}</Field>
        <Field label="Strategy">{m.strategy ?? "—"}</Field>
        <Field label="Candle">{m.candle ?? "—"}</Field>
        {plan ? (
          <>
            <Field label="Most per buy">{plan.max} ETH</Field>
            <Field label="Sells at">{[plan.takeProfit === OFF ? "" : `up ${plan.takeProfit}%`, plan.stopLoss === OFF ? "" : `down ${plan.stopLoss}%`].filter(Boolean).join(", ") || "its own choice"}</Field>
          </>
        ) : null}
      </div>
      {agent ? (
        <>
          <h2 className="mt-4 text-brand">
            Now <span className="text-muted-foreground">only you see this</span>
          </h2>
          {agent.hello ? (
            <Field label="Says" className="whitespace-normal! break-words">
              <Live text={agent.hello} /> {agent.helloAt ? <span className="text-muted-foreground">{when(agent.helloAt)} ago</span> : null}
            </Field>
          ) : null}
          <Field label="Looking at" fade>{coins.length ? <Live text={coins.join(", ")} /> : <span className="text-muted-foreground">nothing in the last 10 minutes</span>}</Field>
          {agent.last ? (
            <Field label="Last step" fade>
              <Live text={agent.last} /> {agent.lastAt ? <span className="text-muted-foreground">{when(agent.lastAt)} ago</span> : null}
            </Field>
          ) : null}
          <Field label="Waiting" className="whitespace-normal!">
            {asked.map(t => (
              <span key={t.id} className="flex flex-wrap gap-x-4">
                <span className={t.side === "buy" ? "text-good" : "text-bad"}>{t.side === "buy" ? `buy ${t.symbol} with ${t.hbar} HBAR` : `sell ${t.pct}% of your ${t.symbol}`}</span>
                <span className="text-muted-foreground">{when(t.at)} ago</span>
                <a href={`/trade?hedera=${t.id}`} className="text-sky-400 hover:text-foreground">review</a>
              </span>
            ))}
            {waiting.length ? (
              waiting.map(p => (
                <span key={p.id} className="flex flex-wrap gap-x-4">
                  <span className={p.side === "buy" ? "text-good" : "text-bad"}>{p.side === "buy" ? `buy ${p.symbol} with ${p.amount} ETH` : `sell ${p.amount}% of your ${p.symbol}`}</span>
                  <span className="text-muted-foreground">{when(p.at)} ago</span>
                  <Key k="→" onClick={() => onPending(p)}>review</Key>
                </span>
              ))
            ) : asked.length ? null : (
              <span className="text-muted-foreground">no trade needs your answer</span>
            )}
          </Field>
        </>
      ) : null}
      <h2 className="mt-4 text-brand">Holds</h2>
      {value?.holds.length ? (
        <div className="overflow-x-auto tabular-nums">
          <div className="min-w-[32rem]">
            <Head cols={HOLDS} names={["coin", "amount", "paid", "now", "change"]} />
            {value.holds.map((h, i) => {
              const now = (prices?.[h.token] ?? 0) * h.amount;
              return (
                <div key={`${h.token}${i}`} className={HOLDS}>
                  <Coin symbol={h.symbol} token={h.token} onOpen={onCoin} />
                  <span>{num(h.amount, 4)}</span>
                  <span>{usd(h.paidUsd)}</span>
                  <span>{now ? usd(now) : "—"}</span>
                  <span className={now ? tone(now - h.paidUsd) : ""}>{now && h.paidUsd ? pct((now / h.paidUsd - 1) * 100) : "—"}</span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="text-muted-foreground">{value ? "no coins right now" : (error ?? "loading")}</p>
      )}
      <h2 className="mt-4 text-brand">Trades ({m.trades})</h2>
      {value?.trades.length ? (
        <div className="max-h-72 overflow-auto tabular-nums">
          <div className="min-w-[40rem]">
            <Head cols={`${TRADES} sticky top-0 bg-background`} names={["age", "side", "coin", "amount", "usd", "profit", "tx"]} />
            {value.trades.map(t => (
              <div key={t.hash} className={TRADES}>
                <span className="text-muted-foreground">{when(t.ts)}</span>
                <span className={t.side === "buy" ? "text-good" : "text-bad"}>{t.side.toUpperCase()}</span>
                <Coin symbol={t.symbol} token={t.token} onOpen={onCoin} />
                <span>{num(t.amount, 4)}</span>
                <span>{usd(t.usd)}</span>
                <span title="After fees and gas" className={t.profitUsd === null ? "text-muted-foreground" : tone(t.profitUsd)}>
                  {t.profitUsd === null ? "—" : `${signed(t.profitUsd)} ${t.profitPct === null ? "" : pct(t.profitPct)}`}
                </span>
                <a href={`https://basescan.org/tx/${t.hash}`} target="_blank" rel="noreferrer" className="text-sky-400">
                  basescan
                </a>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-muted-foreground">{value ? "no trades yet" : (error ?? "loading")}</p>
      )}
      {mine ? (
        <>
          <h2 className="mt-4 text-brand">
            Decisions <span className="text-muted-foreground">only you see these</span>
          </h2>
          {decisions.length ? (
            <ol className="max-h-48 overflow-auto">
              {decisions.map(e => (
                <li key={decisionKey(e)} className="flex gap-3">
                  <span className="w-10 shrink-0 text-muted-foreground">{when(e.ms)}</span>
                  <span className={`w-12 shrink-0 ${e.action === "buy" ? "text-good" : e.action === "sell" ? "text-bad" : "text-muted-foreground"}`}>{(e.action ?? "").toUpperCase()}</span>
                  <span className="min-w-0 break-words">
                    <Stream text={[e.blocked, e.symbol, e.detail, e.reason].filter(Boolean).join(" · ")} play={fresh.has(decisionKey(e))} />
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-muted-foreground">no decisions yet</p>
          )}
        </>
      ) : null}
      {onAgents ? (
        <p className="mt-4">
          <Key k="→" onClick={onAgents}>agents tab</Key>
        </p>
      ) : null}
    </Modal>
  );
};
