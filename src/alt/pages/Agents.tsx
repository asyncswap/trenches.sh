import { claudeCodeAdd } from "../../trade/mcpCommand";
import { useState } from "react";
import { Check, Copy, Inbox, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  addConnection,
  isActive,
  pendingLink,
  removeConnection,
  useConnections,
} from "../../trade/connections";
import { AGENT_LOGOS } from "../../trade/agentLogos";
import { Mascot } from "../../trade/Mascot";
import { CLIENTS, type ClientName } from "../../trade/loops";
import { openLogin, useWallet } from "../../trade/wallet";
import { PageHeader, Section, showToast } from "../bits";
import { go, soft } from "../nav";

const since = (ms: number | null) => {
  if (!ms) return "never";
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  return s < 60
    ? `${s}s ago`
    : s < 3600
      ? `${Math.floor(s / 60)}m ago`
      : s < 86_400
        ? `${Math.floor(s / 3600)}h ago`
        : `${Math.floor(s / 86_400)}d ago`;
};

const commandFor = (client: ClientName, url: string) =>
  client === "Claude Code"
    ? claudeCodeAdd(url)
    : client === "Codex"
      ? `codex mcp add trenches --url ${url}`
      : url;

const Connect = () => {
  const [client, setClient] = useState<ClientName>("Claude Code");
  const [keys, setKeys] = useState<Partial<Record<ClientName, string>>>({});
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const key = keys[client];
  const command = commandFor(
    client,
    `${location.origin}/mcp/${key ?? `k_${"•".repeat(48)}`}`,
  );
  const copy = async () => {
    try {
      setBusy(true);
      let k = key;
      if (!k) {
        k = (await addConnection(client)).key;
        const made = k;
        soft(() => setKeys((m) => ({ ...m, [client]: made })));
      }
      await navigator.clipboard.writeText(
        commandFor(client, `${location.origin}/mcp/${k}`),
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (e) {
      showToast({ tone: "bad", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="grid gap-3">
      <div>
        <h2 className="font-medium">Connect an agent</h2>
        <p className="text-sm text-pretty text-muted-foreground">
          Your agent reads markets and proposes trades.
        </p>
      </div>
      <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-4">
        {CLIENTS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setClient(c)}
            aria-pressed={c === client}
            style={
              c === client ? { borderColor: AGENT_LOGOS[c]?.color } : undefined
            }
            className={cn(
              "flex flex-col items-start gap-3 rounded-xl border bg-card p-3 text-left text-sm font-medium transition-colors",
              c === client ? "border-foreground" : "hover:border-foreground/30",
            )}
          >
            <span className="flex size-8 items-center justify-center rounded-lg bg-muted">
              <Mascot app={c} className="w-4" />
            </span>
            {c}
          </button>
        ))}
      </div>
      <div className="flex min-w-0 items-center gap-2 rounded-lg border bg-muted/40 py-1 pr-1 pl-3">
        <code className="fade-x min-w-0 flex-1 overflow-hidden font-mono text-xs whitespace-nowrap">
          {command}
        </code>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Copy"
          disabled={busy}
          onClick={copy}
        >
          {copied ? <Check /> : <Copy />}
        </Button>
      </div>
    </section>
  );
};

export const AgentsPage = () => {
  const { account, profile } = useWallet();
  const { agents, pending, log } = useConnections();
  const [removing, setRemoving] = useState<string>();
  if (!account && !profile)
    return (
      <>
        <PageHeader
          title="Agents"
          description="Trade from your own chat with Claude, ChatGPT or Codex."
        />
        <Card className="max-w-lg">
          <CardHeader>
            <CardTitle>Log in to connect an agent</CardTitle>
            <CardDescription>
              Each agent gets its own link to trenches, tied to your account.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => openLogin()}>Log in</Button>
          </CardContent>
        </Card>
      </>
    );
  return (
    <>
      <PageHeader
        title="Agents"
        description="Trade from your own chat with Claude, ChatGPT or Codex."
      />
      {pending.length ? (
        <Section
          icon={Inbox}
          title="Waiting for you"
          description="Trades your agents proposed."
          className="mb-6 border-foreground/30"
        >
          <ul className="grid gap-3">
            {pending.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-3 text-sm"
              >
                <span>
                  <span className="font-medium">{p.app}</span> wants to{" "}
                  {p.side ?? "trade"}{" "}
                  <span className="font-medium">{p.symbol}</span>
                </span>
                <Button size="sm" asChild>
                  <a href={pendingLink(p)}>Review</a>
                </Button>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      <div className="grid max-w-xl gap-8">
        <Connect />
        {agents.length ? (
          <section>
            <ul className="grid gap-4">
              {agents.map((a) => {
                const on = isActive(a);
                return (
                  <li key={a.id} className="grid gap-3">
                    <div className="flex items-center gap-3">
                      <span className="relative flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted">
                        <Mascot app={a.app} className="w-5" />
                        <span
                          className={cn(
                            "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-background",
                            on ? "bg-foreground" : "bg-muted-foreground/40",
                          )}
                        />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button type="button" onClick={() => go(`/alt/agents/${a.id}`)} className="font-medium hover:underline">{a.app}</button>
                          {a.wallet ? (
                            <Badge variant="secondary">own wallet</Badge>
                          ) : null}
                          <span className="text-xs text-muted-foreground">
                            {a.seen
                              ? `seen ${since(a.seen)}`
                              : "waiting for hello"}
                          </span>
                        </div>
                      </div>
                      <Button
                        variant={removing === a.id ? "destructive" : "ghost"}
                        size={removing === a.id ? "sm" : "icon-sm"}
                        aria-label="Remove"
                        onClick={() =>
                          removing === a.id
                            ? removeConnection(a.id)
                                .catch((e) =>
                                  showToast({
                                    tone: "bad",
                                    text: (e as Error).message,
                                  }),
                                )
                                .finally(() => setRemoving(undefined))
                            : setRemoving(a.id)
                        }
                      >
                        {removing === a.id ? "Remove, its chats stop" : <Trash2 />}
                      </Button>
                    </div>
                    {(() => {
                      const mine = log
                        .filter((l) => l.app === a.app)
                        .sort((x, y) => y.at - x.at)
                        .slice(0, 8);
                      return mine.length ? (
                        <ul className="ml-[1.125rem] grid gap-2 border-l pl-6 text-sm">
                          {mine.map((l) => (
                            <li
                              key={`${l.at}${l.text}`}
                              className="grid grid-cols-[minmax(0,1fr)_auto] gap-3"
                            >
                              <span
                                className={cn(
                                  "fade-x overflow-hidden whitespace-nowrap",
                                  l.error ? "text-bad" : "text-foreground/80",
                                )}
                              >
                                {l.error ?? l.text}
                              </span>
                              <span className="text-xs text-muted-foreground tabular-nums">
                                {since(l.at)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : a.last ? (
                        <p className="fade-x ml-12 overflow-hidden text-sm whitespace-nowrap text-muted-foreground">
                          {a.last}
                        </p>
                      ) : null;
                    })()}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
      </div>
    </>
  );
};
