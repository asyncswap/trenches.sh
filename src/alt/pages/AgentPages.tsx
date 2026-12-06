import { useState, type ReactNode } from "react";
import { ArrowLeft, Check, Copy, Pause, Play } from "lucide-react";
import { formatUnits, type Address } from "viem";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { COINS, walletCommand, WALLET_APPS } from "../../trade/AgentWallet";
import { CANDLES } from "../../trade/candles";
import { saveChatPlan, useChatPlan } from "../../trade/chat";
import {
  isActive,
  linkWallet,
  pauseWallet,
  useConnections,
  type Connected,
} from "../../trade/connections";
import { CLIENTS, loopMessage, type ClientName } from "../../trade/loops";
import { Mascot } from "../../trade/Mascot";
import { ago } from "../../trade/market";
import {
  landed,
  review,
  sendMove,
  type Asset,
  type Network,
} from "../../trade/move";
import {
  CHECK_IN_PROMPT,
  chatPrompt,
  CHOICES,
  LIMITS,
  OFF,
  TARGETS,
} from "../../trade/plan";
import { rpc as hederaRpc } from "../../trade/saucer";
import { num, usePoll } from "../../trade/ui";
import { publicClient, useWallet } from "../../trade/wallet";
import { CopyLine, Empty, showToast } from "../bits";
import { StrategyDemo } from "../StrategyDemo";
import { loadMembers } from "./Board";
import { TraderRecord } from "./Trader";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { back } from "../nav";

const Back = () => (
  <Button
    variant="ghost"
    size="sm"
    className="-ml-2 mb-4 text-muted-foreground"
    onClick={() => back("/alt/agents")}
  >
    <ArrowLeft />
    Agents
  </Button>
);

const Choice = <T extends string>({
  value,
  options,
  onPick,
  label = (o) => o,
}: {
  value: T;
  options: readonly T[];
  onPick: (v: T) => void;
  label?: (v: T) => ReactNode;
}) => (
  <div className="flex flex-wrap gap-2">
    {options.map((o) => (
      <Button
        key={o}
        size="sm"
        variant={o === value ? "outline" : "secondary"}
        onClick={() => onPick(o)}
      >
        {label(o)}
      </Button>
    ))}
  </div>
);

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="grid gap-2">
    <span className="text-sm text-muted-foreground">{label}</span>
    {children}
  </div>
);

const pct = (v: string) => (v === OFF ? "Off" : `${v}%`);
const withValue = (list: string[], v: string) =>
  list.includes(v) ? list : [...list, v];

const StrategyTab = () => {
  const plan = useChatPlan();
  return (
    <div className="max-w-2xl">
      <div className="grid gap-6">
        <Row label="Strategy">
          <Choice
            value={plan.strategy}
            options={CHOICES}
            onPick={(strategy) => saveChatPlan({ strategy })}
          />
        </Row>
        <Row label="Candle">
          <Choice
            value={plan.candle}
            options={CANDLES}
            onPick={(candle) => saveChatPlan({ candle })}
          />
        </Row>
        <StrategyDemo strategy={plan.strategy} candle={plan.candle} />
        <Row label="Most per buy">
          <Choice
            value={plan.max}
            options={withValue(LIMITS, plan.max)}
            onPick={(max) => saveChatPlan({ max })}
            label={(v) => `${v} ETH`}
          />
        </Row>
        <Row label="Take profit">
          <Choice
            value={plan.takeProfit}
            options={withValue(TARGETS, plan.takeProfit)}
            onPick={(takeProfit) => saveChatPlan({ takeProfit })}
            label={pct}
          />
        </Row>
        <Row label="Stop loss">
          <Choice
            value={plan.stopLoss}
            options={withValue(TARGETS, plan.stopLoss)}
            onPick={(stopLoss) => saveChatPlan({ stopLoss })}
            label={pct}
          />
        </Row>
      </div>
    </div>
  );
};

const STEPS: Record<ClientName, string[]> = {
  "Claude Code": [
    "Start claude in your terminal and paste this. It looks again every 5 minutes.",
    "The first time it asks to use trenches, choose yes and don't ask again.",
  ],
  Codex: [
    "The terminal version has no schedule. Open the desktop app and paste this in a chat.",
  ],
  Claude: [
    "Paste this in a chat with trenches turned on, then choose Schedule. It needs a paid plan.",
  ],
  ChatGPT: [
    "Paste this in a chat with trenches turned on. Every hour needs a paid plan.",
  ],
};

const useCopied = () => {
  const [done, setDone] = useState(false);
  return {
    done,
    copy: (text: string) =>
      void navigator.clipboard
        .writeText(text)
        .then(() => (setDone(true), setTimeout(() => setDone(false), 1500))),
  };
};

const RunningTab = () => {
  const { agents } = useConnections();
  const plan = useChatPlan();
  const [client, setClient] = useState<ClientName>(
    CLIENTS.find((c) => agents.some((a) => a.app === c)) ?? "Claude Code",
  );
  const prompt = agents.length ? CHECK_IN_PROMPT : chatPrompt(plan);
  const message = loopMessage(client, 5, prompt);
  const { done, copy } = useCopied();
  return (
    <div className="max-w-xl">
      <div className="grid gap-5">
        <p className="text-sm text-muted-foreground">
          Put this message on repeat and your agent keeps looking by itself.
        </p>
        <Choice value={client} options={CLIENTS} onPick={setClient} />
        <ul className="grid gap-1 text-sm">
          {STEPS[client].map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
        <div className="relative rounded-lg border bg-muted/40">
          <pre className="max-h-64 overflow-y-auto p-4 pr-12 font-mono text-xs break-words whitespace-pre-wrap">
            {message}
          </pre>
          <Button
            size="icon-sm"
            variant="ghost"
            className="absolute top-2 right-2"
            aria-label="Copy message"
            onClick={() => copy(message)}
          >
            {done ? <Check /> : <Copy />}
          </Button>
        </div>
      </div>
    </div>
  );
};

const balances = async (address: Address) => {
  const [eth, hbar] = await Promise.all([
    publicClient.getBalance({ address }),
    hederaRpc.getBalance({ address }).catch(() => undefined),
  ]);
  return {
    base: Number(formatUnits(eth, 18)),
    hedera: hbar === undefined ? undefined : Number(formatUnits(hbar, 18)),
  };
};

const problem = (e: unknown) =>
  ((e as { shortMessage?: string }).shortMessage ?? (e as Error).message).slice(
    0,
    160,
  );
const fail = (e: unknown) => showToast({ tone: "bad", text: problem(e) });

const SetUp = ({ agent }: { agent: Connected }) => {
  const [key, setKey] = useState<string>();
  const { done, copy } = useCopied();
  const command = key && walletCommand(agent.app, key);
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        Give {agent.app} its own wallet and it trades by itself. It can only
        spend what you put in.
      </p>
      {command ? (
        <>
          <div className="relative rounded-lg border bg-muted/40">
            <pre className="p-4 pr-12 font-mono text-xs break-all whitespace-pre-wrap">
              {command}
            </pre>
            <Button
              size="icon-sm"
              variant="ghost"
              className="absolute top-2 right-2"
              aria-label="Copy command"
              onClick={() => copy(command)}
            >
              {done ? <Check /> : <Copy />}
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            Run it in your terminal where you use {agent.app}. The wallet shows
            up here.
          </p>
        </>
      ) : (
        <Button
          className="w-fit"
          onClick={() =>
            void linkWallet(agent.id).then((r) => setKey(r.key), fail)
          }
        >
          Make a wallet
        </Button>
      )}
    </div>
  );
};

const TopUp = ({ to, onSent }: { to: Address; onSent: () => void }) => {
  const { account } = useWallet();
  const [network, setNetwork] = useState<Network>("base");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const coin = COINS[network];
  const send = async () => {
    if (!account || busy || !amount) return;
    setBusy(true);
    try {
      const hash = await sendMove(
        await review(
          network,
          account,
          { token: null } as Asset,
          to,
          amount,
          [],
        ),
      );
      const ok = await landed(network, hash);
      showToast(
        ok
          ? { tone: "good", text: `Sent ${amount} ${coin.symbol}.` }
          : { tone: "bad", text: "The transfer failed." },
      );
      if (ok) setAmount("");
      onSent();
    } catch (e) {
      fail(e);
    }
    setBusy(false);
  };
  return (
    <div className="grid gap-3">
      <Choice
        value={network}
        options={["base", "hedera"] as Network[]}
        onPick={(n) => (setNetwork(n), setAmount(""))}
        label={(n) => COINS[n].name}
      />
      <div className="flex flex-wrap gap-2">
        {coin.picks.map((v) => (
          <Button
            key={v}
            size="sm"
            variant={v === amount ? "outline" : "secondary"}
            onClick={() => setAmount(v)}
          >
            {v}
          </Button>
        ))}
        <Input
          aria-label={`Amount in ${coin.symbol}`}
          inputMode="decimal"
          placeholder={coin.symbol}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="h-8 w-28"
        />
      </div>
      <p className="text-xs text-muted-foreground">{coin.note}</p>
      <Button
        className="w-fit"
        disabled={busy || !account || !amount}
        onClick={() => void send()}
      >
        {busy
          ? "Sending"
          : `Send ${amount || ""} ${coin.symbol}`.replace("  ", " ")}
      </Button>
    </div>
  );
};

const Ready = ({ agent, address }: { agent: Connected; address: Address }) => {
  const [sent, setSent] = useState(0);
  const { value } = usePoll(() => balances(address), [address, sent], 10_000);
  const on = agent.walletOn === 1;
  const { sendProfits } = useChatPlan();
  return (
    <div className="grid gap-6">
      <div className="grid gap-4">
        <CopyLine text={address} />
        <dl className="grid gap-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Holds</dt>
            <dd className="tabular-nums">
              {value
                ? `${num(value.base, 4)} ETH${value.hedera === undefined ? "" : ` · ${num(value.hedera, 4)} test HBAR`}`
                : "—"}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Status</dt>
            <dd>{on ? "Trades by itself" : "Paused"}</dd>
          </div>
        </dl>
        <Row label="Profits">
          <Choice
            value={sendProfits ? "send" : "keep"}
            options={["keep", "send"] as const}
            onPick={(v) => saveChatPlan({ sendProfits: v === "send" })}
            label={(v) =>
              v === "send" ? "Send to my wallet" : "Keep in this wallet"
            }
          />
        </Row>
        <Button
          variant="outline"
          className="w-fit"
          onClick={() => void pauseWallet(agent.id, !on).catch(fail)}
        >
          {on ? <Pause /> : <Play />}
          {on ? "Pause trading" : "Let it trade"}
        </Button>
      </div>
      <section className="grid gap-3">
        <h2 className="text-sm font-medium">Top up</h2>
        <TopUp to={address} onSent={() => setSent((n) => n + 1)} />
      </section>
      <p className="text-xs text-muted-foreground">
        The key is in ~/.trenches/agents on your computer. If you lose it, the
        money in this wallet is gone.
      </p>
    </div>
  );
};

export const AgentPage = ({ id }: { id: string }) => {
  const { agents, log } = useConnections();
  const plan = useChatPlan();
  const members = usePoll(loadMembers, [], 30_000).value;
  const [tab, setTab] = useState("record");
  const agent = agents.find((a) => a.id === id);
  if (!agent)
    return (
      <div className="max-w-xl">
        <Back />
        <Empty>This agent is not connected.</Empty>
      </div>
    );
  const live = isActive(agent);
  const ranked = members?.find((m) => m.id === agent.id);
  const lines = log
    .filter((l) => l.app === agent.app)
    .slice(-12)
    .reverse();
  const wallet = WALLET_APPS.includes(agent.app);
  return (
    <>
      <div className="flex items-center gap-4 pb-6">
        <span className="relative flex size-14 items-center justify-center rounded-2xl bg-muted">
          <Mascot app={agent.app} className="w-8" />
          <span
            className={cn(
              "absolute -right-0.5 -bottom-0.5 size-3.5 rounded-full border-2 border-background",
              live ? "bg-emerald-500" : "bg-muted-foreground/40",
            )}
          />
        </span>
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{agent.app}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Badge variant="secondary">
              {live
                ? "active"
                : agent.seen
                  ? `seen ${ago(new Date(agent.seen).toISOString())} ago`
                  : "waiting for hello"}
            </Badge>
            <Badge variant="outline">{plan.strategy}</Badge>
            <Badge variant="outline">{plan.candle} candles</Badge>
          </div>
        </div>
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-6">
          <TabsTrigger value="record">Record</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
          <TabsTrigger value="strategy">Settings</TabsTrigger>
          <TabsTrigger value="running">MCP loop</TabsTrigger>
          {wallet ? <TabsTrigger value="wallet">Wallet</TabsTrigger> : null}
        </TabsList>
      </Tabs>
      {tab === "record" ? (
        ranked && ranked.trades ? (
          <TraderRecord m={ranked} />
        ) : (
          <div className="grid gap-3">
            <StrategyDemo
              strategy={plan.strategy}
              candle={plan.candle}
              preview
            />
          </div>
        )
      ) : tab === "activity" ? (
        lines.length ? (
          <ul className="grid max-w-xl gap-2 border-l pl-5 text-sm">
            {lines.map((l) => (
              <li key={l.at + l.text} className="flex justify-between gap-4">
                <span
                  className={cn(
                    "min-w-0",
                    l.error && "text-red-600 dark:text-red-400",
                  )}
                >
                  {l.error ?? l.text}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {ago(new Date(l.at).toISOString())}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            {agent.last ?? "Nothing yet."}
          </p>
        )
      ) : tab === "strategy" ? (
        <StrategyTab />
      ) : tab === "running" ? (
        <RunningTab />
      ) : (
        <Card className="max-w-xl p-5">
          {agent.wallet ? (
            <Ready agent={agent} address={agent.wallet as Address} />
          ) : (
            <SetUp agent={agent} />
          )}
        </Card>
      )}
    </>
  );
};
