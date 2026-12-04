import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Entry } from "./board";
import { candleSeconds } from "./candles";
import { CLIENTS, loopMessage, type ClientName } from "./loops";
import { AgentWalletModal, WALLET_APPS } from "./AgentWallet";
import { ago, onHederaNet } from "./market";
import { saveChatPlan, useChatLog, useChatPlan } from "./chat";
import { ProveWallet } from "./ProveWallet";
import { addConnection, isActive, removeConnection, useConnections, type Pending } from "./connections";
import { EnsName } from "./EnsName";
import { Feed } from "./Leaderboard";
import { Mascot } from "./Mascot";
import { StatusRow, type LogLine } from "./Logs";
import type { LedgerTrade } from "./fills";
import { AI_PICKS, chatPrompt, CHECK_IN_PROMPT, CHOICES, HELLO_PROMPT, LIMITS, LOSS_RANGE, MAX_RANGE, OFF, PROFIT_RANGE, TARGETS, typed, type Plan, type Range } from "./plan";
import { CandlePicker, StrategyBox, type Coin } from "./Strategies";
import { withHedera } from "./hederaTrades";
import { withSaid } from "./watching";
import { Action, Box, Field, INPUT, Key, Modal, useKeys } from "./ui";
import { FORK, openLogin, useWallet } from "./wallet";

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

export const ClientPicker = ({ value, onPick }: { value: ClientName; onPick: (c: ClientName) => void }) => (
  <Field label="App" className="whitespace-normal!">
    <span className="flex flex-wrap gap-x-4">
      {CLIENTS.map(c => (
        <button key={c} type="button" onClick={() => onPick(c)} aria-pressed={c === value} className={pickStyle(c === value)}>
          {c}
        </button>
      ))}
    </span>
  </Field>
);

const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);

const setupFor = (client: ClientName, url: string): { copy: string; how: string } =>
  ({
    "Claude Code": { copy: `claude mcp add --transport http trenches ${url}`, how: "Run this in your terminal, then start claude. If you added trenches before, run claude mcp remove trenches first." },
    Codex: { copy: `codex mcp add trenches --url ${url}`, how: "Run this in your terminal, then start codex." },
    Claude: { copy: url, how: LOCAL ? "Claude cannot reach this computer. Use trenches.sh for this one, or pick Claude Code here." : "In Claude, open Connectors, choose Add custom connector and paste this address." },
    ChatGPT: { copy: url, how: LOCAL ? "ChatGPT cannot reach this computer. Use trenches.sh for this one, or pick Codex here." : "In ChatGPT settings, turn on Developer mode, create a connector and paste this address." },
  })[client];

export const useCopy = (idle = "copy") => {
  const [copied, setCopied] = useState<"copied" | "could not copy">();
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(undefined), 1_500);
    return () => clearTimeout(id);
  }, [copied]);
  return { label: copied ?? idle, copy: (text: string) => navigator.clipboard.writeText(text).then(() => setCopied("copied"), () => setCopied("could not copy")) };
};

const Setup = ({ client, url }: { client: ClientName; url: string }) => {
  const { label, copy } = useCopy();
  const setup = setupFor(client, url);
  return (
    <>
      <code className="fade-x my-3 block overflow-x-auto border border-brand/40 p-3 pr-8 whitespace-nowrap text-sky-400">{setup.copy}</code>
      <Action onClick={() => copy(setup.copy)}>{label}</Action>
      <p className="mt-3 text-muted-foreground">{setup.how}</p>
    </>
  );
};

const CopyLine = ({ text }: { text: string }) => {
  const { label, copy } = useCopy();
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3">
      <code className="min-w-0 break-words text-sky-400">{text}</code>
      <Action onClick={() => copy(text)}>{label}</Action>
    </div>
  );
};

const ConnectModal = ({ member, onClose }: { member: boolean; onClose: () => void }) => {
  const { agents } = useConnections();
  const [client, setClient] = useState<ClientName>("Claude Code");
  const [made, setMade] = useState<{ id: string; key: string; client: ClientName }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const agent = agents.find(a => a.id === made?.id);
  const make = () => {
    setBusy(true);
    setError(undefined);
    addConnection(client)
      .then(m => setMade({ ...m, client }))
      .catch(e => setError((e as Error).message))
      .finally(() => setBusy(false));
  };
  if (made && agent?.hello)
    return (
      <Modal title="Connect your MCP" onClose={onClose}>
        <div role="status">
          <p className="text-good">● {made.client} is connected</p>
          <p className="break-words">{agent.hello}</p>
        </div>
      </Modal>
    );
  return (
    <Modal title="Connect your MCP" onClose={onClose}>
      <ClientPicker value={client} onPick={c => (setClient(c), setMade(undefined), setError(undefined))} />
      {made ? (
        <>
          <h3 className="mt-3 text-brand">1. Add trenches to {made.client}</h3>
          <Setup client={made.client} url={`${location.origin}/mcp/${made.key}`} />
          <p className="text-muted-foreground">This link is yours alone, so keep it private. It can read and suggest trades, but it cannot move your money. You see it only once.</p>
          <h3 className="mt-4 text-brand">2. Ask it to say hello</h3>
          <CopyLine text={HELLO_PROMPT} />
          <p role="status" className="mt-4 border border-dashed border-brand/60 px-3 py-2 text-brand">
            {agent?.seen ? `○ ${made.client} found the link. Waiting for its hello.` : `○ Waiting for ${made.client}. Its first message shows up here.`}
          </p>
        </>
      ) : member ? (
        <>
          <p className="my-3 text-muted-foreground">You get your own link for this app. That is how trenches knows this agent is yours.</p>
          <Action onClick={make} disabled={busy}>{busy ? "making it" : "Make my link"}</Action>
        </>
      ) : (
        <>
          <p className="my-3 text-muted-foreground">Log in to get your own link. Your agent then shows up here and on the leaderboard.</p>
          <Action
            onClick={() => {
              try {
                openLogin();
                onClose();
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            Log in
          </Action>
          <p className="mt-4 text-muted-foreground">You can also connect without an account. It works, but it does not show up here.</p>
          <Setup client={client} url={`${location.origin}/mcp`} />
        </>
      )}
      {error ? <p role="alert" className="mt-3 text-bad">{error}</p> : null}
    </Modal>
  );
};

const AmountPicker = ({ label, unit, choices, range, value, onPick }: { label: string; unit: string; choices: string[]; range: Range; value: string; onPick: (v: string) => void }) => {
  const [draft, setDraft] = useState("");
  const amount = typed(draft, range);
  const wrong = draft.trim() !== "" && !amount;
  const save = () => {
    if (!amount) return;
    onPick(amount);
    setDraft("");
  };
  return (
    <div className="group">
      <Field label={label} className="whitespace-normal!">
        <span className="flex flex-wrap items-center gap-x-4">
          {(choices.includes(value) ? choices : [...choices, value]).map(v => (
            <button key={v} type="button" onClick={() => onPick(v)} aria-pressed={v === value} className={pickStyle(v === value)}>
              {v === OFF || unit !== "%" ? v : `${v}%`}
            </button>
          ))}
          {unit === "%" ? null : <span className="text-muted-foreground">{unit}</span>}
          <form
            onSubmit={e => (e.preventDefault(), save())}
            className={`flex items-center gap-x-2 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100 ${draft ? "" : "opacity-0"}`}
          >
            <input aria-label={`${label}, your own amount in ${unit}`} aria-invalid={wrong} inputMode="decimal" placeholder="your own" value={draft} onChange={e => setDraft(e.target.value)} className={`${INPUT} placeholder:text-muted-foreground`} />
            <span className="text-muted-foreground">{unit}</span>
            <button type="submit" disabled={!amount} className="text-brand hover:text-foreground disabled:opacity-40">
              save
            </button>
          </form>
          {wrong ? <span role="alert" className="text-bad">from {range.min} to {range.max}</span> : null}
        </span>
      </Field>
    </div>
  );
};

const PlanModal = ({ linked, onClose }: { linked: boolean; onClose: () => void }) => {
  const plan = useChatPlan();
  return (
    <Modal title="How it trades" onClose={onClose}>
      <Picks plan={plan} save={saveChatPlan} />
      <Field label="Size">AI decides each time</Field>
      <AmountPicker label="Most per buy" unit="ETH" choices={LIMITS} range={MAX_RANGE} value={plan.max} onPick={max => saveChatPlan({ max })} />
      <AmountPicker label="Take profit" unit="%" choices={TARGETS} range={PROFIT_RANGE} value={plan.takeProfit} onPick={takeProfit => saveChatPlan({ takeProfit })} />
      <AmountPicker label="Stop loss" unit="%" choices={TARGETS} range={LOSS_RANGE} value={plan.stopLoss} onPick={stopLoss => saveChatPlan({ stopLoss })} />
      <p className="mt-3 text-muted-foreground">When a coin is up or down that much from what you paid, your agent asks to sell all of it. You still approve the sale.</p>
      <p className="text-muted-foreground">{linked ? "Changes save right away. Your agent gets them at its next check in." : "Changes save right away. Send your chat the message again after a change."}</p>
    </Modal>
  );
};

const loopSteps = (client: ClientName) =>
  ({
    "Claude Code": ["Start claude in your terminal and paste this. It looks again every 5 minutes.", "The first time it asks to use trenches, choose yes and don't ask again. If not, it stops there and waits for you."],
    Codex: ["The terminal version has no schedule. Open the desktop app instead and paste this in a chat."],
    Claude: ["Paste this in a chat with trenches turned on, then choose Schedule. It needs a paid plan.", "Let it use trenches without asking each time. If not, it can stop and wait for you."],
    ChatGPT: ["Paste this in a chat with trenches turned on. Every hour needs a paid plan."],
  })[client];

const LoopModal = ({ prompt, onClose }: { prompt: string; onClose: () => void }) => {
  const { agents } = useConnections();
  const [client, setClient] = useState<ClientName>(CLIENTS.find(c => agents.some(a => a.app === c)) ?? "Claude Code");
  const { label, copy } = useCopy();
  const message = loopMessage(client, 5, prompt);
  return (
    <Modal title="Keep it running" onClose={onClose}>
      <p className="mb-3 text-muted-foreground">Your agent looks at the market once for each message. Put the message on repeat and it keeps looking by itself.</p>
      <ClientPicker value={client} onPick={setClient} />
      {loopSteps(client).map(step => (
        <p key={step} className="mt-3">{step}</p>
      ))}
      <code className="my-3 block max-h-48 overflow-y-auto border border-brand/40 p-3 break-words text-sky-400">{message}</code>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Action onClick={() => copy(message)}>{label}</Action>
        <a href="?docs=prompts" className="text-brand hover:text-foreground">more prompts to copy</a>
      </div>
    </Modal>
  );
};

const STEP = "flex flex-wrap items-baseline gap-x-4";

const ChatSteps = ({ wallet, member }: { wallet?: string; member: boolean }) => {
  const plan = useChatPlan();
  const { agents } = useConnections();
  const { label, copy } = useCopy();
  const [modal, setModal] = useState<"connect" | "plan" | "loop">();
  const linked = agents.length > 0;
  const prompt = linked ? CHECK_IN_PROMPT : chatPrompt({ ...plan, wallet });
  useKeys(
    e => {
      if (e.key === "+") setModal("connect");
      else if (e.key === "e") setModal("plan");
      else if (e.key === "m") copy(prompt);
      else if (e.key === "i") setModal("loop");
      else return false;
    },
    [prompt],
  );
  return (
    <div className="min-w-0">
      <div className={STEP}>
        <h2 className="text-brand">1. Connect your MCP</h2>
        <Key k="+" onClick={() => setModal("connect")}>{agents.length ? "add another" : "connect"}</Key>
      </div>
      <div className={STEP}>
        <h2 className="text-brand">2. Choose how it trades</h2>
        <Key k="e" onClick={() => setModal("plan")}>edit</Key>
      </div>
      <div className={STEP}>
        <h2 className="text-brand">3. Send it this message</h2>
        <span className="group relative">
          <Key k="m" onClick={() => copy(prompt)}>{label}</Key>
          <span role="tooltip" className="absolute top-full left-0 z-20 mt-1 hidden w-[min(40rem,80vw)] border border-brand/70 bg-background p-3 break-words text-foreground group-focus-within:block group-hover:block max-sm:fixed max-sm:inset-x-4 max-sm:top-auto max-sm:w-auto">
            {prompt}
          </span>
        </span>
      </div>
      <div className={STEP}>
        <h2 className="text-brand">4. Keep it running</h2>
        <Key k="i" onClick={() => setModal("loop")}>how</Key>
      </div>
      {modal === "connect" ? <ConnectModal member={member} onClose={() => setModal(undefined)} /> : null}
      {modal === "loop" ? <LoopModal prompt={prompt} onClose={() => setModal(undefined)} /> : null}
      {modal === "plan" ? <PlanModal linked={linked} onClose={() => setModal(undefined)} /> : null}
    </div>
  );
};

const when = (ms: number) => ago(new Date(ms).toISOString());

const Connected = ({ member, wallet, onPending }: { member: boolean; wallet?: string; onPending: (p: Pending) => void }) => {
  const { agents, pending, ready, error, names, ens } = useConnections();
  const [removing, setRemoving] = useState<string>();
  const [walletOf, setWalletOf] = useState<string>();
  const opened = agents.find(a => a.id === walletOf);
  const [problem, setProblem] = useState<string>();
  useKeys(
    e => {
      if (e.key === "r" && pending[0]) onPending(pending[0]);
      else return false;
    },
    [pending],
  );
  return (
    <div className="min-w-0">
      <h2 className="text-brand">Connected</h2>
      {pending.map((p, i) => (
        <div key={p.id} className="flex flex-wrap gap-x-4">
          <span className={p.side === "buy" ? "text-good" : "text-bad"}>
            {p.side === "buy" ? `buy ${p.symbol} with ${p.amount} ETH` : `sell ${p.amount}% of your ${p.symbol}`}
          </span>
          <span className="text-muted-foreground">
            {p.app}, {when(p.at)} ago
          </span>
          <Key k={i ? "→" : "r"} onClick={() => onPending(p)}>review</Key>
        </div>
      ))}
      {agents.map(a => {
        const called = !!a.last;
        const active = called && isActive(a);
        const color = active ? "text-good" : called ? "text-muted-foreground" : "text-brand";
        return (
          <div key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 sm:grid-cols-[8rem_8rem_minmax(0,1fr)_auto]">
            <span title={a.client ?? undefined} className="whitespace-nowrap">
              <span className={color}>{active ? "●" : "○"}</span> {a.app}
            </span>
            <span className={`whitespace-nowrap max-sm:order-3 ${color}`}>{called && a.seen ? `${active ? "active" : "quiet"} ${when(a.seen)} ago` : a.seen ? "link found" : "waiting"}</span>
            <span className={`min-w-0 overflow-hidden whitespace-nowrap text-muted-foreground max-sm:order-4 max-sm:col-span-2 ${called ? "" : "fade-x"}`}>
              {called && WALLET_APPS.includes(a.app) ? (
                <button type="button" onClick={() => setWalletOf(a.id)} className="text-sky-400 hover:text-foreground">
                  {!a.wallet ? (ens ? "give it a wallet and a name" : "give it a wallet") : a.walletOn ? "agent wallet" : "agent wallet, paused"}
                </button>
              ) : called ? "" : "Ask it to say hello to trenches"}
            </span>
            <button
              type="button"
              onClick={() => (removing === a.id ? removeConnection(a.id).catch(e => setProblem((e as Error).message)).finally(() => setRemoving(undefined)) : setRemoving(a.id))}
              onBlur={() => setRemoving(undefined)}
              aria-label={`Remove ${a.app}`}
              className={removing === a.id ? "text-bad" : "text-muted-foreground hover:text-foreground"}
            >
              {removing === a.id ? "click again to remove" : "remove"}
            </button>
            {a.wallet && names[a.app] ? (
              <span className="order-5 col-span-full overflow-hidden whitespace-nowrap fade-x sm:col-start-2">
                <EnsName {...names[a.app]!} />
              </span>
            ) : null}
          </div>
        );
      })}
      {agents.length ? null : (
        <p className={error ? "text-bad" : "text-muted-foreground"}>{error ?? (member ? (ready ? "No agent yet. Connect your MCP in step 1 and it shows up here." : "loading") : "Log in and connect your MCP. You then see here what it is doing.")}</p>
      )}
      {opened ? <AgentWalletModal agent={opened} onClose={() => setWalletOf(undefined)} /> : null}
      <ProveWallet wallet={wallet} />
      {problem ? <p role="alert" className="text-bad">{problem}</p> : null}
    </div>
  );
};

export const Agents = ({ coin, mine, logs, wallet, right, onLogs, onPending }: { coin?: Coin; logs: LogLine[]; mine?: LedgerTrade[]; wallet?: string; right: ReactNode; onLogs: () => void; onPending: (p: Pending) => void }) => {
  const member = !!useWallet().profile || FORK;
  const [all, setAll] = useState<Agent[]>([]);
  const [error, setError] = useState<string>();
  const [index, setIndex] = useState(0);
  const chatPlan = useChatPlan();
  const { agents: linked, hedera } = useConnections();
  const chatLog = withHedera(withSaid(useChatLog(), linked), hedera);
  const claude = linked.some(a => a.app === "Claude Code" && a.last);
  const turn = useRef(0);
  const request = (init?: RequestInit) => {
    const mine = ++turn.current;
    return api(init)
      .then(a => mine === turn.current && (setAll(a), setError(undefined)))
      .catch(e => mine === turn.current && setError((e as Error).message));
  };
  useEffect(() => {
    if (!LOCAL) return;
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
  const names = ["Connect agent", ...agents.map(a => a.name)];
  useKeys(
    e => {
      if (names[Number(e.key) - 1]) setIndex(Number(e.key) - 1);
      else if (e.key === " " && agent) toggle();
      else return false;
    },
    [agent, names.length],
  );

  const feed = (agent?.entries ?? chatLog).filter(e => e.kind !== "mark").reverse();
  const used = [...new Set(feed.flatMap(e => (e.strategy && e.strategy !== AI_PICKS ? [e.strategy] : [])))];
  const status = agent && statusOf(agent);
  const mark = agent?.entries.findLast(e => e.kind === "mark");
  const title = agents.length ? (
    <span className="fade-x flex min-w-0 gap-4 overflow-x-auto whitespace-nowrap pr-6">
      Agents
      {names.map((name, i) => (
        <Key key={name} k={String(i + 1)} onClick={() => setIndex(i)}>
          <span className={i === (agent ? index : 0) ? "text-foreground" : "text-muted-foreground"}>{name}</span>
        </Key>
      ))}
    </span>
  ) : (
    "Agents"
  );
  return (
    <>
      {agent && status ? (
        <Box className="shrink-0" title={title} right={right}>
          <Field label="Model" fade>{agent.model}</Field>
          <Field label="Status" className={status.color}>
            {status.text} <Key k="space" onClick={toggle}>{agent.plan.on ? "pause" : "resume"}</Key>
          </Field>
          <Picks plan={plan} save={save} />
          <Field label="Holds" fade>{mark?.positions?.length ? mark.positions.map(p => p.symbol).join(", ") : "—"}</Field>
          <p className="text-muted-foreground">
            The AI makes every decision, each time a {plan.candle} candle closes. That is up to {(86_400 / candleSeconds(plan.candle)).toLocaleString()} paid model calls a day.
          </p>
          {error ? <p className="text-bad">{error}</p> : null}
        </Box>
      ) : (
        <Box className="shrink-0" title={title} right={right}>
          <div className="flex gap-x-6 gap-y-3 max-sm:flex-col sm:items-center">
            {claude ? <Mascot app="Claude Code" className="w-20 shrink-0 sm:w-36" /> : null}
            <div className="grid min-w-0 flex-1 gap-x-10 gap-y-3 lg:grid-cols-2">
              <ChatSteps wallet={wallet} member={member} />
              <Connected member={member} wallet={wallet} onPending={onPending} />
            </div>
          </div>
          {linked.length || logs.length ? <StatusRow logs={logs} onClick={onLogs} className={`mt-2 ${claude ? "sm:grid-cols-[9.5rem_minmax(0,1fr)_auto]" : ""}`} /> : null}
        </Box>
      )}
      <StrategyBox
        coin={coin}
        mine={agent ? undefined : mine}
        initial={plan.strategy === AI_PICKS ? used[0] : plan.strategy}
        candle={plan.candle}
        picker={false}
        names={onHederaNet() ? undefined : plan.strategy !== AI_PICKS ? [plan.strategy] : used.length ? used : undefined}
        empty={agent ? "No strategy used yet. The ones this agent trades with show up here." : "No strategy yet. Pick one in step 2, or leave it on AI picks and the ones your chat uses show up here after its first trade."}
      />
      <Feed
        title={`Decisions (${feed.length})`}
        feed={feed}
        empty={agent ? "no decisions yet" : "Nothing yet. Send your chat the message in step 3. Each trade it suggests waits here for your yes or no."}
      />
    </>
  );
};
