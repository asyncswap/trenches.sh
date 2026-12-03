import { deskConfig, hashscan } from "./topics";
import { useTopic, type Entry } from "./useTopic";

const params = new URLSearchParams(location.search);
const network = params.get("network") ?? deskConfig.network;
const signalsTopic = params.get("signals") ?? deskConfig.signalsTopic;
const decisionsTopic = params.get("decisions") ?? deskConfig.decisionsTopic;

const time = (consensusAt: string) =>
  new Date(Number(consensusAt.split(".")[0]) * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

const kindTone: Record<string, string> = {
  trade: "text-good",
  simulated: "text-good",
  blocked: "text-bad",
  failed: "text-bad",
  "awaiting-approval": "text-brand",
  pass: "text-muted-foreground",
};

const Column = ({ title, topicId, count, children }: { title: string; topicId: string; count: number; children: React.ReactNode }) => (
  <section className="flex min-w-0 flex-col border-border border-t md:border-t-0 md:border-l first:border-0">
    <header className="flex items-baseline justify-between gap-3 px-4 py-3 border-border border-b">
      <h2 className="text-lg">{title}</h2>
      {topicId ? (
        <a className="text-muted-foreground text-xs hover:text-foreground" href={`${hashscan(network)}/topic/${topicId}`} target="_blank" rel="noreferrer">
          {topicId} · {count}
        </a>
      ) : null}
    </header>
    <ol className="flex flex-col">{children}</ol>
  </section>
);

const SignalCard = ({ entry }: { entry: Entry }) => (
  <li className="px-4 py-3 border-border border-b">
    <div className="flex items-baseline justify-between gap-3 text-muted-foreground text-xs">
      <span>#{entry.seq} · scout</span>
      <span>{time(entry.consensusAt)}</span>
    </div>
    <p className="mt-1">{entry.headline}</p>
    {entry.source ? (
      <a className="text-muted-foreground text-xs hover:text-foreground" href={entry.source} target="_blank" rel="noreferrer">
        @{entry.author}
      </a>
    ) : null}
    <ul className="mt-2 flex flex-wrap gap-2 text-xs">
      {entry.calls?.map(c => (
        <li key={c.tokenId + c.side} className={`border-border border px-2 py-0.5 ${c.side === "buy" ? "text-good" : "text-bad"}`}>
          {c.side} {c.tokenId} · {c.conviction}
        </li>
      ))}
    </ul>
  </li>
);

const DecisionCard = ({ entry }: { entry: Entry }) => (
  <li className="px-4 py-3 border-border border-b">
    <div className="flex items-baseline justify-between gap-3 text-muted-foreground text-xs">
      <span>
        #{entry.seq} · {entry.agent}
        {entry.signal ? ` · signal #${entry.signal}` : ""}
      </span>
      <span>{time(entry.consensusAt)}</span>
    </div>
    <p className="mt-1">
      <span className={kindTone[entry.kind] ?? ""}>{entry.kind}</span> {entry.side} {entry.symbol ?? entry.tokenId}
      {entry.hbar ? ` · ${entry.hbar} HBAR` : ""}
      {entry.expectedOut ? ` → ${Number(entry.expectedOut).toLocaleString()} ${entry.symbol}` : ""}
    </p>
    {entry.detail ? <p className="text-muted-foreground text-sm">{entry.rule ? `[${entry.rule}] ` : ""}{entry.detail}</p> : null}
    {entry.reason ? <p className="mt-1 text-muted-foreground text-xs">{entry.reason}</p> : null}
    {entry.txId ? (
      <a className="text-xs hover:text-foreground text-muted-foreground" href={`${hashscan(network)}/transaction/${entry.txId}`} target="_blank" rel="noreferrer">
        {entry.txId} · {entry.status}
      </a>
    ) : null}
  </li>
);

export const Desk = () => {
  const signals = useTopic(network, signalsTopic);
  const decisions = useTopic(network, decisionsTopic);
  const trades = decisions.entries.filter(e => e.kind === "trade" || e.kind === "simulated");
  const spent = trades.reduce((sum, e) => sum + (e.hbar ?? 0), 0);

  if (!signalsTopic || !decisionsTopic) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16">
        <h1 className="text-2xl">trenches desk</h1>
        <p className="mt-4 text-muted-foreground">No topics set. Open with ?signals=0.0.x&amp;decisions=0.0.y</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen">
      <header className="flex flex-wrap items-baseline justify-between gap-3 px-4 py-4 border-border border-b">
        <h1 className="text-2xl">
          <a href="/">trenches</a> desk
        </h1>
        <p className="text-muted-foreground text-sm">
          {network} · {trades.length} trades · {spent} HBAR deployed
          {signals.error || decisions.error ? <span className="text-bad"> · {signals.error ?? decisions.error}</span> : null}
        </p>
      </header>
      <div className="grid md:grid-cols-2">
        <Column title="signals" topicId={signalsTopic} count={signals.entries.length}>
          {signals.entries.map(e => (
            <SignalCard key={e.seq} entry={e} />
          ))}
        </Column>
        <Column title="agents" topicId={decisionsTopic} count={decisions.entries.length}>
          {decisions.entries.map(e => (
            <DecisionCard key={e.seq} entry={e} />
          ))}
        </Column>
      </div>
    </main>
  );
};
