import { useEffect, useMemo, useState } from "react";
import { agentFills, agentStats, rank, topicReader, type Entry, type TopicMessage, type HouseAgent, type Owner, type Stats, type Status } from "./board";
import { isCandle } from "./candles";
import { Calendar, money, MONTHS, toneOf } from "./Calendar";
import house from "./house-agents.json";
import { inMonth, summarise } from "./ledger";
import { ago } from "./market";
import { StrategyBox } from "./Strategies";
import { Avatar, Box, Field, Key, num, pct, tone, useKeys } from "./ui";
import { FORK, useWallet } from "./wallet";

export type AgentRow = HouseAgent & { entries: Entry[]; stats: Stats; loaded: boolean; error?: string };
export type Board = { rows: AgentRow[]; network: string };

const network = house.network;
const agents = house.agents as HouseAgent[];
let board: Promise<Record<string, TopicMessage[]>> | undefined;
const stored = (id: string) => async () => {
  board ??= fetch("/api/board").then(r => (r.ok ? r.json() : {}));
  return (await board)[id] ?? [];
};
const readers = new Map(agents.map(a => [a.id, topicReader(network, a.topic, undefined, stored(a.id))]));

export const useBoard = (active: boolean, everyMs = 10_000): Board => {
  const [data, setData] = useState<Record<string, { entries?: Entry[]; error?: string }>>({});
  useEffect(() => {
    if (!active) return;
    let live = true;
    const run = () =>
      agents.forEach(a =>
        readers
          .get(a.id)!()
          .then(entries => live && setData(d => ({ ...d, [a.id]: { entries } })))
          .catch(e => live && setData(d => ({ ...d, [a.id]: { entries: d[a.id]?.entries, error: (e as Error).message } }))),
      );
    run();
    const id = setInterval(run, everyMs);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [active, everyMs]);
  const rows = useMemo(
    () =>
      rank(
        agents.map(a => {
          const entries = data[a.id]?.entries ?? [];
          return { ...a, entries, stats: agentStats(entries, a.budgetEth), loaded: !!data[a.id]?.entries, error: data[a.id]?.error };
        }),
      ),
    [data],
  );
  return { rows, network };
};

const topicUrl = (net: string, topic: string) => `https://hashscan.io/${net}/topic/${topic}`;
const messageUrl = (net: string, topic: string, seq: number) => `https://${net === "mainnet" ? "mainnet" : "testnet"}.mirrornode.hedera.com/api/v1/topics/${topic}/messages/${seq}`;
const since = (ms: number) => ago(new Date(ms).toISOString());
const fixed = (n: number | undefined) => (n === undefined ? "—" : n.toFixed(2));
const statusColor: Record<Status, string> = { running: "text-good", stopped: "text-bad", "dry run": "text-brand", "no record": "text-muted-foreground" };
const statusText = (a: AgentRow) => (a.loaded ? a.stats.status : a.error ? "offline" : "loading");

const Return = ({ agent, net }: { agent: AgentRow; net: string }) => {
  const { returnPct, lastSeq } = agent.stats;
  if (returnPct === undefined || lastSeq === undefined) return <span className="text-muted-foreground">—</span>;
  return (
    <a
      href={messageUrl(net, agent.topic, lastSeq)}
      target="_blank"
      rel="noreferrer"
      title={`Hedera message #${lastSeq}`}
      onClick={e => e.stopPropagation()}
      className={`${tone(returnPct)} underline decoration-dotted`}
    >
      {pct(returnPct)}
    </a>
  );
};

const useOwner = () => {
  const { profile } = useWallet();
  return (a: HouseAgent): Owner | undefined => a.owner ?? (FORK && profile ? { handle: profile.handle, image: profile.image } : undefined);
};

const User = ({ owner, fallback = "you" }: { owner?: Owner; fallback?: string }) =>
  owner ? (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar profile={owner} className="size-5 text-xs" />
      <span className="fade-x min-w-0 flex-1 overflow-hidden whitespace-nowrap">{owner.handle ? `@${owner.handle}` : fallback}</span>
    </span>
  ) : (
    <span className="text-muted-foreground">—</span>
  );

const BOARD_COLS = "grid grid-cols-[1.5rem_8rem_4rem_minmax(5.5rem,1fr)_7rem_3.5rem_4rem_3.75rem_4rem_4.5rem_2.5rem_3.5rem_2.5rem_5rem] items-center gap-2";

const BoardHead = ({ cols }: { cols: string }) => (
  <div className={`${cols} sticky top-0 z-10 bg-background text-sky-400 head-fade`}>
    <span>#</span>
    <span>user</span>
    <span>agent</span>
    <span>model</span>
    <span>strategy</span>
    <span>candle</span>
    <span>return</span>
    <span title="Annualized from hourly returns, shown after 24 hours">sharpe</span>
    <span title="Annualized from hourly returns, shown after 24 hours">sortino</span>
    <span>drawdown</span>
    <span>wins</span>
    <span>trades</span>
    <span>age</span>
    <span>status</span>
  </div>
);

type Member = { handle: string | null; image: string | null; wallet: string | null; joined: number; trades: number };

const Members = () => {
  const [list, setList] = useState<Member[]>();
  useEffect(() => {
    let live = true;
    const load = () =>
      fetch("/api/users")
        .then(r => (r.ok ? r.json() : []))
        .then(v => live && setList(Array.isArray(v) ? v : []))
        .catch(() => live && setList([]));
    load();
    const id = setInterval(load, 30_000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, []);
  const cols = BOARD_COLS;
  if (!list?.length)
    return <p className="pt-4 text-center text-muted-foreground italic">{list ? "No one here yet. Log in and you are the first." : "loading"}</p>;
  return (
    <div className="min-w-[1050px] tabular-nums">
      <BoardHead cols={cols} />
      {list.map(m => (
        <div key={`${m.handle}${m.wallet}${m.joined}`} className={`${cols} text-muted-foreground`}>
          <span>—</span>
          <span className="text-foreground" title={m.wallet ?? undefined}>
            <User owner={{ handle: m.handle ?? undefined, image: m.image ?? undefined }} fallback={m.wallet ?? "anon"} />
          </span>
          <span>—</span>
          <span>—</span>
          <span>—</span>
          <span>—</span>
          <span>—</span>
          <span>—</span>
          <span>—</span>
          <span>—</span>
          <span>—</span>
          <span className="text-foreground">{m.trades}</span>
          <span>{since(m.joined)}</span>
          <span>—</span>
        </div>
      ))}
    </div>
  );
};

export const BoardBox = ({ board, cursor, onOpen }: { board: Board; cursor: number; onOpen: (id: string) => void }) => {
  const cols = BOARD_COLS;
  const ownerOf = useOwner();
  const failed = board.rows.find(r => r.error);
  return (
    <Box title={`Leaderboard (${board.rows.length}) return on budget`} className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-auto">
        {board.rows.length === 0 ? (
          <Members />
        ) : (
          <div className="min-w-[1050px] tabular-nums">
            <BoardHead cols={cols} />
            {board.rows.map((a, i) => (
              <div key={a.id} onClick={() => onOpen(a.id)} className={`${cols} cursor-pointer ${i === cursor ? "bg-brand/15" : "hover:bg-muted/50"}`}>
                <span className={i === cursor ? "text-brand" : "text-muted-foreground"}>{a.stats.returnPct === undefined ? "—" : i + 1}</span>
                <User owner={ownerOf(a)} />
                <span className="text-foreground">{a.name}</span>
                <span className="fade-x overflow-hidden whitespace-nowrap text-muted-foreground">{a.model}</span>
                <span className="whitespace-nowrap">{a.stats.strategy ?? "—"}</span>
                <span>{a.stats.candle ?? "—"}</span>
                <Return agent={a} net={board.network} />
                <span>{fixed(a.stats.sharpe)}</span>
                <span>{fixed(a.stats.sortino)}</span>
                <span>{a.stats.maxDrawdownPct === undefined ? "—" : `${a.stats.maxDrawdownPct.toFixed(1)}%`}</span>
                <span>{a.stats.winRatePct === undefined ? "—" : `${a.stats.winRatePct.toFixed(0)}%`}</span>
                <span>{a.stats.trades}</span>
                <span>{a.stats.startedAt ? since(a.stats.startedAt) : "—"}</span>
                <span className={a.loaded ? statusColor[a.stats.status] : "text-muted-foreground"}>{statusText(a)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      {board.rows.length ? (
        <p className={failed ? "text-bad" : "text-muted-foreground"}>{failed ? `${failed.name} · ${failed.error}` : `computed in your browser from each agent's Hedera ${board.network} topic`}</p>
      ) : null}
    </Box>
  );
};

const describe = (e: Entry) => {
  if (e.kind === "trade") return `${e.side === "buy" ? "bought" : "sold"} ${e.symbol ?? ""} ${e.side === "buy" ? `for ${num(e.spendEth ?? 0, 4)} ETH` : `for about ${num(e.exitEth ?? 0, 4)} ETH`}`;
  if (e.kind === "error") return e.detail ?? "error";
  return [e.blocked ? `blocked: ${e.blocked}` : "", e.symbol ?? "", e.reason ?? ""].filter(Boolean).join(" · ");
};

const Signals = ({ signals }: { signals: Entry["signals"] }) =>
  signals && typeof signals === "object" ? (
    <span className="block text-muted-foreground">
      {Object.entries(signals).map(([name, now]) => (
        <span key={name} className="mr-4 inline-block whitespace-nowrap">
          {name} <span className={now === "in" ? "text-good" : "text-bad"}>{String(now)}</span>
        </span>
      ))}
    </span>
  ) : null;

const label = (e: Entry) => (e.kind === "trade" ? (e.dryRun ? "DRY RUN" : "TRADE") : e.kind === "error" ? "ERROR" : (e.action ?? "").toUpperCase());
const labelColor = (e: Entry) => (e.kind === "error" ? "text-bad" : e.action === "buy" || e.side === "buy" ? "text-good" : e.action === "sell" || e.side === "sell" ? "text-bad" : "text-muted-foreground");

const AgentCalendar = ({ entries, month, day, onMonth, onDay }: { entries: Entry[]; month: Date; day?: number; onMonth: (by: number) => void; onDay: (day?: number) => void }) => {
  const [y, m] = [month.getFullYear(), month.getMonth()];
  const fills = useMemo(() => inMonth(agentFills(entries), y, m), [entries, y, m]);
  const total = summarise(fills);
  return (
    <Box
      title={
        <span className="flex gap-3 whitespace-nowrap">
          <Key k="←" onClick={() => onMonth(-1)} />
          <span>
            PnL — {MONTHS[m]} {y}
          </span>
          <Key k="→" onClick={() => onMonth(1)} />
        </span>
      }
      right={<span className={`max-sm:hidden ${toneOf(total.usd)}`}>{money(total.usd)}</span>}
    >
      <Calendar fills={fills} y={y} m={m} day={day} onPick={onDay} compact />
    </Box>
  );
};

export const Feed = ({ title, feed, empty, link }: { title: string; feed: Entry[]; empty: string; link?: (e: Entry) => string }) => (
  <Box title={title} className="flex min-h-72 flex-1 flex-col">
    <ol className="min-h-0 flex-1 basis-0 overflow-auto tabular-nums">
      {feed.length === 0 ? <li className="pt-4 text-center text-muted-foreground italic">{empty}</li> : null}
      {feed.map(e => (
        <li key={`${e.ms}:${e.seq}:${e.kind}`} className="flex flex-wrap gap-x-3 max-sm:mb-2 sm:flex-nowrap">
          <span className="w-10 shrink-0 text-muted-foreground">{since(e.ms)}</span>
          <span className={`w-16 shrink-0 ${labelColor(e)}`}>{label(e)}</span>
          <span className="min-w-0 break-words max-sm:order-last max-sm:w-full sm:flex-1">
            {describe(e)}
            <Signals signals={e.signals} />
          </span>
          {e.candle && e.kind === "decision" ? (
            <span title="Candle size and how long the AI took" className="shrink-0 text-muted-foreground">
              {e.candle}
              {typeof e.seconds === "number" ? ` · ${e.seconds}s` : ""}
            </span>
          ) : null}
          {e.hash ? (
            <a href={`https://basescan.org/tx/${e.hash}`} target="_blank" rel="noreferrer" className="shrink-0 text-sky-400">
              basescan
            </a>
          ) : null}
          {link && e.seq ? (
            <a href={link(e)} target="_blank" rel="noreferrer" title="Hedera message" className="shrink-0 text-sky-400">
              #{e.seq}
            </a>
          ) : null}
        </li>
      ))}
    </ol>
  </Box>
);

export const AgentBox = ({ agent, network: net }: { agent?: AgentRow; network: string }) => {
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [day, setDay] = useState<number>();
  const ownerOf = useOwner();
  const shift = (by: number) => {
    setMonth(d => new Date(d.getFullYear(), d.getMonth() + by, 1));
    setDay(undefined);
  };
  useKeys(e => (e.key === "ArrowLeft" ? shift(-1) : e.key === "ArrowRight" ? shift(1) : false), []);
  if (!agent)
    return (
      <Box title="Agent" className="min-h-0 flex-1">
        <p className="pt-4 text-center text-muted-foreground italic">no agent by that name</p>
      </Box>
    );
  const s = agent.stats;
  const from = day ? new Date(month.getFullYear(), month.getMonth(), day).getTime() : 0;
  const to = day ? new Date(month.getFullYear(), month.getMonth(), day + 1).getTime() : Infinity;
  const feed = agent.entries.filter(e => e.kind !== "mark" && e.ms >= from && e.ms < to).slice(-200).reverse();
  return (
    <div className="-mt-3 flex min-h-0 flex-1 flex-col gap-4 overflow-auto pt-3">
      <div className="grid shrink-0 gap-4 lg:grid-cols-2">
        <Box title={agent.name}>
          <Field label="User">
            <User owner={ownerOf(agent)} />
          </Field>
          <Field label="Model" fade>{agent.model}</Field>
          <Field label="Status" className={agent.loaded ? statusColor[s.status] : "text-muted-foreground"}>{statusText(agent)}</Field>
          <Field label="Wallet" fade>
            <a href={`https://basescan.org/address/${agent.address}`} target="_blank" rel="noreferrer" className="text-sky-400">
              {agent.address}
            </a>
          </Field>
          <Field label="Topic">
            <a href={topicUrl(net, agent.topic)} target="_blank" rel="noreferrer" className="text-sky-400">
              {agent.topic}
            </a>
          </Field>
          <Field label="Strategy">{s.strategy ?? "—"}</Field>
          <Field label="Candle">{s.candle ?? "—"}</Field>
          <Field label="Equity">{s.equityEth === undefined ? "—" : `${num(s.equityEth, 4)} ETH`}</Field>
          <Field label="Return">
            <Return agent={agent} net={net} />
          </Field>
        </Box>
        <AgentCalendar entries={agent.entries} month={month} day={day} onMonth={shift} onDay={setDay} />
      </div>
      <StrategyBox initial={s.strategy} candle={isCandle(s.candle) ? s.candle : undefined} />
      <Feed
        title={`Decisions (${feed.length})${day ? ` — ${day} ${MONTHS[month.getMonth()]}` : ""}`}
        feed={feed}
        empty={agent.loaded ? (day ? "no decisions that day" : "no decisions recorded yet") : (agent.error ?? "loading decisions")}
        link={e => messageUrl(net, agent.topic, e.seq)}
      />
    </div>
  );
};
