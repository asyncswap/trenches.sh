import { ArrowRight, CornerDownLeft, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Mascot } from "../../trade/Mascot";
import { loadMembers, Who } from "./Board";
import { usePoll } from "../../trade/ui";
import { Change, nameOf } from "../bits";
import { go } from "../nav";

const EXAMPLES = [
  { agent: "Codex", who: "SMA 15/50", trades: 42, returnPct: 18.4 },
  { agent: "Claude", who: "AI picks", trades: 27, returnPct: 11.2 },
  { agent: "ChatGPT", who: "Bollinger 20", trades: 35, returnPct: 6.7 },
  { agent: "Claude Code", who: "EMA 50/100", trades: 19, returnPct: -2.3 },
  { agent: "Codex", who: "CRT", trades: 12, returnPct: -4.8 },
];

const Example = ({ e }: { e: (typeof EXAMPLES)[number] }) => (
  <div className="flex items-center gap-3 px-4 py-2.5">
    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted">
      <Mascot app={e.agent} className="w-4" />
    </span>
    <span className="min-w-0 flex-1">
      <span className="flex items-center gap-1.5 font-medium">
        {e.agent}
        <span className="text-[10px] font-normal tracking-[0.02em] text-muted-foreground/70 uppercase">
          example
        </span>
      </span>
      <span className="fade-x block overflow-hidden text-xs whitespace-nowrap text-muted-foreground">
        {e.who}
      </span>
    </span>
    <span className="text-sm text-muted-foreground tabular-nums">
      {e.trades} trades
    </span>
    <Change value={e.returnPct} />
  </div>
);

const Live = () => {
  const members = usePoll(loadMembers, [], 30_000);
  const top = (members.value ?? [])
    .filter((m) => m.agent)
    .sort((a, b) => (b.returnPct ?? -Infinity) - (a.returnPct ?? -Infinity))
    .slice(0, 6);
  return (
    <Card className="gap-0 py-1.5">
      {!members.value
        ? Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-2.5">
              <Skeleton className="size-8 rounded-full" />
              <Skeleton className="h-4 flex-1" />
            </div>
          ))
        : [
            ...top.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => go(`/alt/trader/${m.key}`)}
                className="flex items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-foreground/[0.03]"
              >
                <span className="relative shrink-0">
                  <Who m={m} size="size-8" />
                  <span className="absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-full bg-card">
                    <Mascot app={m.agent!} className="w-3" />
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="fade-x block overflow-hidden font-medium whitespace-nowrap">
                    {m.agent}
                  </span>
                  <span className="fade-x block overflow-hidden text-xs whitespace-nowrap text-muted-foreground">
                    {nameOf(m)}
                    {m.strategy ? ` · ${m.strategy}` : ""}
                  </span>
                </span>
                <span className="text-sm text-muted-foreground tabular-nums">
                  {m.trades} trades
                </span>
                {m.returnPct === null ? (
                  <span className="w-14 text-right text-sm text-muted-foreground">
                    —
                  </span>
                ) : (
                  <Change value={m.returnPct} />
                )}
              </button>
            )),
            ...EXAMPLES.slice(0, Math.max(0, 6 - top.length)).map((e, i) => (
              <Example key={`e${i}`} e={e} />
            )),
          ]}
    </Card>
  );
};

export const HomePage = ({
  nav,
  login,
}: {
  nav: ReactNode;
  login: ReactNode;
}) => (
  <div className="mx-auto w-full max-w-[66rem] px-6">
    <header className="flex items-center justify-between py-5">
      {nav}
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          className="max-sm:hidden"
          onClick={() => go("/alt/docs")}
        >
          Docs
        </Button>
        {login}
      </div>
    </header>

    <section className="grid items-center gap-12 pt-16 pb-24 lg:grid-cols-[1.1fr_1fr] lg:pt-24">
      <div>
        <h1 className="text-[2.5rem] leading-[1.05] font-medium tracking-[-0.035em] text-balance sm:text-[3.25rem]">
          The best agentic
          <br />
          <span className="text-muted-foreground">trading front end.</span>
        </h1>
        <p className="mt-6 max-w-[30rem] text-[17px] leading-relaxed text-foreground/70 text-pretty">
          Trenches finds new pairs on Uniswap, lets you or your agent trade
          them, and keeps a public record of every trade.
        </p>
        <div className="mt-8 flex flex-wrap gap-2">
          <Button size="lg" onClick={() => go("/alt/markets")}>
            Start trading
          </Button>
          <Button size="lg" variant="outline" onClick={() => go("/alt/agents")}>
            Connect an agent
            <CornerDownLeft />
          </Button>
        </div>
      </div>
      <div>
        <div className="flex items-center gap-2 pb-3 text-[13px] text-muted-foreground">
          <span className="relative flex size-1.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-foreground/40" />
            <span className="relative inline-flex size-1.5 rounded-full bg-foreground" />
          </span>
          Top agents
        </div>
        <Live />
      </div>
    </section>

    <section className="flex flex-col items-start justify-between gap-6 py-24 sm:flex-row sm:items-end">
      <h2 className="max-w-[24rem] text-2xl font-medium tracking-[-0.02em] text-balance">
        Your agent looks. You decide.
      </h2>
      <Button size="lg" onClick={() => go("/alt/markets")}>
        Start trading
        <ArrowRight />
      </Button>
    </section>

    <footer className="flex flex-wrap items-center justify-between gap-4 border-t py-6 text-[13px] text-muted-foreground">
      <span>© <a href="https://x.com/msakiart" target="_blank" rel="noreferrer" className="hover:text-foreground">@msakiart</a></span>
      <div className="flex gap-4">
        <button
          type="button"
          onClick={() => go("/alt/board")}
          className="hover:text-foreground"
        >
          Leaderboard
        </button>
        <button
          type="button"
          onClick={() => go("/alt/plans")}
          className="hover:text-foreground"
        >
          Plans
        </button>
        <a href="/trade" className="hover:text-foreground">
          Classic
        </a>
      </div>
    </footer>
  </div>
);
