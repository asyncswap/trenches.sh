import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Entry } from "./board";
import { candleSeconds } from "./candles";
import { saveChatPlan, useChatLog, useChatPlan } from "./chat";
import { Feed } from "./Leaderboard";
import { AI_PICKS, chatPrompt, CHOICES, LIMITS, type Plan } from "./plan";
import { CandlePicker, StrategyBox, type Coin } from "./Strategies";
import { Box, Field, Key, useKeys } from "./ui";

type Agent = { id: string; name: string; model: string; needs: string | null; plan: Plan; entries: Entry[] };

const api = async (init?: RequestInit): Promise<Agent[]> => {
  const res = await fetch("/api/dev/agents", init);
  if (!res.headers.get("content-type")?.includes("json")) return [];
  const body = await res.json();
  if (!res.ok) throw new Error(body.error);
  return body;
};

const STALE = 120_000;

const statusOf = (a: Agent) => {
  if (!a.plan.on) return { text: "paused", color: "text-brand" };
  const last = a.entries.at(-1);
  if (!last || Date.now() - last.ms > Math.max(STALE, candleSeconds(a.plan.candle) * 2000)) return { text: "not running", color: "text-muted-foreground" };
  return last.kind === "error" ? { text: "error", color: "text-bad" } : { text: a.entries.findLast(e => e.kind === "mark")?.dryRun ? "dry run" : "running", color: "text-good" };
};

const pickStyle = (on: boolean) => (on ? "text-foreground underline underline-offset-4" : "text-muted-foreground hover:text-foreground");

const Picks = ({ plan, save }: { plan: Plan; save: (change: Partial<Plan>) => void }) => (
  <>
    <Field label="Strategy">
      <span className="flex flex-wrap gap-x-4">
        {CHOICES.map(c => (
          <button key={c} type="button" onClick={() => save({ strategy: c })} aria-pressed={c === plan.strategy} className={pickStyle(c === plan.strategy)}>
            {c}
          </button>
        ))}
      </span>
    </Field>
    <Field label="Candle">
      <CandlePicker value={plan.candle} onPick={candle => save({ candle })} />
    </Field>
  </>
);

const PUBLIC_MCP = "https://trenches.sh/mcp";
const CLIENTS = ["Claude Code", "Codex", "Claude", "ChatGPT"] as const;
type ClientName = (typeof CLIENTS)[number];

const setupFor = (client: ClientName, url: string): { copy: string; how: string } =>
  ({
    "Claude Code": { copy: `claude mcp add --transport http trenches ${url}`, how: "Run this in your terminal, then start claude." },
    Codex: { copy: `codex mcp add trenches --url ${url}`, how: "Run this in your terminal, then start codex." },
    Claude: { copy: PUBLIC_MCP, how: "In Claude, open Connectors, choose Add custom connector and paste this address." },
    ChatGPT: { copy: PUBLIC_MCP, how: "In ChatGPT settings, turn on Developer mode, create a connector and paste this address." },
  })[client];

const useCopy = () => {
  const [copied, setCopied] = useState<string>();
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(undefined), 1_500);
    return () => clearTimeout(id);
  }, [copied]);
  return { copied, copy: (what: string, text: string) => navigator.clipboard.writeText(text).then(() => setCopied(what), () => setCopied(`${what} failed`)) };
};

const ChatBox = ({ title, wallet }: { title: ReactNode; wallet?: string }) => {
  const plan = useChatPlan();
  const [client, setClient] = useState<ClientName>("Claude Code");
  const { copied, copy } = useCopy();
  const setup = setupFor(client, `${location.origin}/mcp`);
  const prompt = chatPrompt({ strategy: plan.strategy, candle: plan.candle, max: plan.max, wallet });
  const label = (what: string) => (copied === what ? "copied" : copied === `${what} failed` ? "could not copy" : "copy");
  useKeys(
    e => {
      if (e.key === "c") copy("setup", setup.copy);
      else if (e.key === "m") copy("message", prompt);
      else return false;
    },
    [setup.copy, prompt],
  );
  return (
    <Box className="shrink-0" title={title}>
      <p className="text-muted-foreground">Your own chat is the trader. It decides, you approve each trade here with your wallet. No API key needed.</p>
      <h2 className="mt-3 text-brand">1. Connect your chat</h2>
      <Field label="App">
        <span className="flex flex-wrap gap-x-4">
          {CLIENTS.map(c => (
            <button key={c} type="button" onClick={() => setClient(c)} aria-pressed={c === client} className={pickStyle(c === client)}>
              {c}
            </button>
          ))}
        </span>
      </Field>
      <div className="flex gap-4">
        <code className="fade-x min-w-0 overflow-x-auto whitespace-nowrap pr-6 text-sky-400">{setup.copy}</code>
        <Key k="c" onClick={() => copy("setup", setup.copy)}>{label("setup")}</Key>
      </div>
      <p className="text-muted-foreground">{setup.how}</p>
      <h2 className="mt-3 text-brand">2. Choose how it trades</h2>
      <Picks plan={plan} save={saveChatPlan} />
      <Field label="Size">AI decides each time</Field>
      <Field label="Most per buy">
        <span className="flex flex-wrap gap-x-4">
          {LIMITS.map(v => (
            <button key={v} type="button" onClick={() => saveChatPlan({ max: v })} aria-pressed={v === plan.max} className={pickStyle(v === plan.max)}>
              {v}
            </button>
          ))}
          <span className="text-muted-foreground">ETH</span>
        </span>
      </Field>
      <h2 className="mt-3 flex gap-4 text-brand">
        3. Send it this message
        <span className="group relative">
          <Key k="m" onClick={() => copy("message", prompt)}>{label("message")}</Key>
          <span role="tooltip" className="absolute top-full left-0 z-20 mt-1 hidden w-[min(40rem,80vw)] border border-brand/70 bg-background p-3 break-words text-foreground group-focus-within:block group-hover:block">
            {prompt}
          </span>
        </span>
      </h2>
      <p className="text-muted-foreground">Hover over copy to read it.</p>
    </Box>
  );
};

export const Agents = ({ coin, wallet, onBack }: { coin?: Coin; wallet?: string; onBack: () => void }) => {
  const [all, setAll] = useState<Agent[]>([]);
  const [error, setError] = useState<string>();
  const [index, setIndex] = useState(0);
  const chatPlan = useChatPlan();
  const chatLog = useChatLog();
  const turn = useRef(0);
  const request = (init?: RequestInit) => {
    const mine = ++turn.current;
    return api(init)
      .then(a => mine === turn.current && (setAll(a), setError(undefined)))
      .catch(e => mine === turn.current && setError((e as Error).message));
  };
  useEffect(() => {
    request();
    const id = setInterval(request, 3_000);
    return () => (clearInterval(id), void turn.current++);
  }, []);

  const agents = all.filter(a => !a.needs || a.entries.length);
  const agent = agents[index - 1];
  const plan = agent?.plan ?? chatPlan;
  const save = (change: Partial<Plan>) => {
    if (!agent) return;
    const next = { ...agent.plan, ...change };
    setAll(list => list.map(a => (a.id === agent.id ? { ...a, plan: next } : a)));
    request({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: agent.id, plan: next }) });
  };
  const toggle = () => agent && save({ on: !agent.plan.on });
  const names = ["Your chat", ...agents.map(a => a.name)];
  useKeys(
    e => {
      if (e.key === "Escape") onBack();
      else if (names[Number(e.key) - 1]) setIndex(Number(e.key) - 1);
      else if (e.key === " " && agent) toggle();
      else return false;
    },
    [agent, names.length],
  );

  const feed = (agent?.entries ?? chatLog).filter(e => e.kind !== "mark").reverse();
  const used = [...new Set(feed.flatMap(e => (e.strategy && e.strategy !== AI_PICKS ? [e.strategy] : [])))];
  const status = agent && statusOf(agent);
  const mark = agent?.entries.findLast(e => e.kind === "mark");
  const title = (
    <span className="fade-x flex min-w-0 gap-4 overflow-x-auto whitespace-nowrap pr-6">
      Agents
      {names.map((name, i) => (
        <Key key={name} k={String(i + 1)} onClick={() => setIndex(i)}>
          <span className={i === (agent ? index : 0) ? "text-foreground" : "text-muted-foreground"}>{name}</span>
        </Key>
      ))}
    </span>
  );
  return (
    <>
      <div className="-mt-3 flex min-h-0 flex-1 flex-col gap-4 overflow-auto pt-3">
        {agent && status ? (
          <Box className="shrink-0" title={title}>
            <Field label="Model" fade>{agent.model}</Field>
            <Field label="Status" className={status.color} fade>{status.text}</Field>
            <Picks plan={plan} save={save} />
            <Field label="Holds" fade>{mark?.positions?.length ? mark.positions.map(p => p.symbol).join(", ") : "—"}</Field>
            <p className="text-muted-foreground">
              The AI makes every decision, each time a {plan.candle} candle closes. That is up to {(86_400 / candleSeconds(plan.candle)).toLocaleString()} paid model calls a day.
            </p>
            {error ? <p className="text-bad">{error}</p> : null}
          </Box>
        ) : (
          <ChatBox title={title} wallet={wallet} />
        )}
        <StrategyBox
          coin={coin}
          initial={plan.strategy === AI_PICKS ? used[0] : plan.strategy}
          candle={plan.candle}
          picker={false}
          names={plan.strategy === AI_PICKS ? used : [plan.strategy]}
          empty={agent ? "No strategy used yet. The ones this agent trades with show up here." : "No strategy yet. Pick one in step 2, or leave it on AI picks and the ones your chat uses show up here after its first trade."}
        />
        <Feed
          title={`Decisions (${feed.length})`}
          feed={feed}
          empty={agent ? "no decisions yet" : "Nothing yet. Send your chat the message in step 3. Each trade it suggests waits here for your yes or no."}
        />
      </div>
      <footer className="border border-brand/70 px-3 py-2">
        <div className="fade-x flex gap-5 overflow-x-auto pr-6">
          <Key k="Esc" onClick={onBack}>back</Key>
          {names.length > 1 ? <Key k={names.map((_, i) => i + 1).join(" ")}>agent</Key> : null}
          {agent ? <Key k="space" onClick={toggle}>{agent.plan.on ? "pause" : "resume"}</Key> : null}
        </div>
      </footer>
    </>
  );
};
