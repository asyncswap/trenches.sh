import {
  Activity,
  ArrowLeft,
  Coins,
  Percent,
  Repeat,
  Wallet,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Trader } from "../../../worker/agents";
import type { BoardMember } from "../../../worker/store";
import { money, toneOf } from "../../trade/Calendar";
import { explorer, usd } from "../../trade/market";
import { num, usePoll } from "../../trade/ui";
import { Change, Empty, nameOf, Rows, Section, Side, StatCard } from "../bits";
import { back, vt } from "../nav";
import { loadMembers, memberCache, Who } from "./Board";

const when = (ts: number) =>
  new Date(ts).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

export const TraderRecord = ({ m }: { m: BoardMember }) => {
  const detail = usePoll(
    async () => {
      const r = await fetch(`/api/trader?key=${encodeURIComponent(m.key)}`);
      if (!r.ok) throw new Error(`trader ${r.status}`);
      return (await r.json()) as Trader;
    },
    [m.key],
    30_000,
  );
  const d = detail.value;
  return (
    <>
      <div className="grid grid-cols-2 gap-4 pb-6 lg:grid-cols-4">
        <StatCard
          icon={Percent}
          label="Return"
          value={<Change value={m.returnPct} className="text-lg" />}
        />
        <StatCard
          icon={Wallet}
          label="Profit"
          value={
            d ? (
              d.profitUsd === null ? (
                "—"
              ) : (
                <span className={toneOf(d.profitUsd)}>
                  {money(d.profitUsd)}
                </span>
              )
            ) : undefined
          }
        />
        <StatCard
          icon={Activity}
          label="Win rate"
          value={m.winRatePct === null ? "—" : `${m.winRatePct.toFixed(0)}%`}
        />
        <StatCard
          icon={Repeat}
          label="Trades"
          value={m.trades.toLocaleString()}
        />
      </div>
      <div className="grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <Section icon={Coins} title="Holds" description="Coins still open.">
          {!d ? (
            <Rows n={3} />
          ) : !d.holds.length ? (
            <Empty>Nothing open.</Empty>
          ) : (
            <ul className="grid gap-3 text-sm">
              {d.holds.map((h) => (
                <li key={h.token} className="flex justify-between gap-4">
                  <span className="font-medium">{h.symbol}</span>
                  <span className="text-right text-muted-foreground tabular-nums">
                    {num(h.amount, 4)} · paid {usd(h.paidUsd)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section icon={Repeat} title="Trades" description="Newest first.">
          {!d ? (
            <Rows n={6} />
          ) : !d.trades.length ? (
            <Empty>No trades yet.</Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Coin</TableHead>
                  <TableHead className="text-right">Value</TableHead>
                  <TableHead className="text-right">Profit</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">
                    When
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {d.trades.map((t) => (
                  <TableRow key={t.hash}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Side side={t.side} />
                        <a
                          href={explorer("tx", t.hash)}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium hover:underline"
                        >
                          {t.symbol}
                        </a>
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {usd(t.usd)}
                    </TableCell>
                    <TableCell
                      className={`text-right tabular-nums ${t.profitUsd === null ? "text-muted-foreground" : toneOf(t.profitUsd)}`}
                    >
                      {t.profitUsd === null ? "—" : money(t.profitUsd)}
                    </TableCell>
                    <TableCell className="hidden text-right text-muted-foreground sm:table-cell">
                      {when(t.ts)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Section>
      </div>
    </>
  );
};

export const TraderPage = ({ id }: { id: string }) => {
  const members = usePoll(
    () =>
      memberCache.has(id)
        ? Promise.resolve([...memberCache.values()])
        : loadMembers(),
    [id],
    60_000,
  );
  const m = memberCache.get(id) ?? members.value?.find((x) => x.key === id);
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="-ml-2 mb-4 text-muted-foreground"
        onClick={() => back("/alt/board")}
      >
        <ArrowLeft />
        Leaderboard
      </Button>
      {!m ? (
        members.value ? (
          <Empty>This trader is not on the leaderboard.</Empty>
        ) : (
          <Skeleton className="h-16 w-72" />
        )
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-4 pb-6">
            <Who m={m} size="size-16" />
            <div className="min-w-0 flex-1">
              <h1
                style={vt("name", m.key)}
                className="fade-x w-fit max-w-full overflow-hidden text-2xl font-semibold tracking-tight whitespace-nowrap"
              >
                {nameOf(m)}
              </h1>
              <div className="mt-1 flex flex-wrap gap-2">
                <Badge variant="secondary">{m.agent ?? "by hand"}</Badge>
                {m.strategy ? (
                  <Badge variant="outline">{m.strategy}</Badge>
                ) : null}
                {m.candle ? (
                  <Badge variant="outline">{m.candle} candles</Badge>
                ) : null}
              </div>
            </div>
          </div>
          <TraderRecord m={m} />
        </>
      )}
    </>
  );
};
