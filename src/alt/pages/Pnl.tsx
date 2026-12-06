import { useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Percent, Receipt, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { money, MONTHS } from "../../trade/Calendar";
import { daysInMonth, fillUsd, inMonth, leadDays, summarise, toFills, useTrades } from "../../trade/ledger";
import { useWallet } from "../../trade/wallet";
import { Empty, PageHeader, Section, StatCard } from "../bits";
import { soft } from "../nav";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const toneOf = (v: number) => (v > 0 ? "text-emerald-700 dark:text-emerald-400" : v < 0 ? "text-red-600 dark:text-red-400" : "text-muted-foreground");
const tint = (v: number, on: boolean) =>
  v > 0
    ? on
      ? "bg-emerald-500/30 text-emerald-800 dark:text-emerald-300"
      : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
    : v < 0
      ? on
        ? "bg-red-500/30 text-red-700 dark:text-red-300"
        : "bg-red-500/10 text-red-600 dark:text-red-400"
      : on
        ? "bg-muted"
        : "bg-muted/50";

export const PnlPage = () => {
  const { account } = useWallet();
  const fills = toFills(useTrades());
  const now = new Date();
  const [month, setMonth] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [day, setDay] = useState<number>();
  const { y, m } = month;
  const monthFills = useMemo(() => inMonth(fills, y, m), [fills, y, m]);
  const shown = day ? monthFills.filter(f => new Date(f.ts).getDate() === day) : monthFills;
  const sum = summarise(shown);
  const known = shown.filter(f => f.costKnown).length;
  const shift = (by: number) =>
    soft(() => {
      const d = new Date(y, m + by, 1);
      setMonth({ y: d.getFullYear(), m: d.getMonth() });
      setDay(undefined);
    });
  const thisMonth = y === now.getFullYear() && m === now.getMonth();
  const scope = day ? `${day} ${MONTHS[m]}` : `${MONTHS[m]} ${y}`;

  return (
    <>
      <PageHeader
        title="PnL"
        description="Profit from every sell, by day. Tap a day to see its trades."
        actions={
          <>
            <Button variant="outline" size="icon" onClick={() => shift(-1)} aria-label="Last month">
              <ChevronLeft />
            </Button>
            <span className="w-36 text-center text-sm font-medium">
              {MONTHS[m]} {y}
            </span>
            <Button variant="outline" size="icon" onClick={() => shift(1)} disabled={thisMonth} aria-label="Next month">
              <ChevronRight />
            </Button>
          </>
        }
      />
      <div className="grid grid-cols-2 gap-4 pb-6 lg:grid-cols-3">
        <StatCard icon={Wallet} label={`Profit · ${scope}`} value={<span className={toneOf(sum.usd)}>{money(sum.usd)}</span>} />
        <StatCard icon={Receipt} label="Sells" value={sum.trades.toLocaleString()} />
        <StatCard icon={Percent} label="Win rate" value={known ? `${Math.round((sum.wins / known) * 100)}%` : "—"} className="max-lg:col-span-2" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <Section icon={CalendarDays} title="Calendar" description={account ? undefined : "Log in to keep your trades on every device."}>
          <div className="grid grid-cols-7 gap-1.5 text-center text-xs tabular-nums">
            {WEEKDAYS.map(d => (
              <span key={d} className="pb-1 text-muted-foreground">
                {d}
              </span>
            ))}
            {Array.from({ length: daysInMonth(y, m) }, (_, i) => {
              const d = i + 1;
              const s = summarise(monthFills.filter(f => new Date(f.ts).getDate() === d));
              const on = d === day;
              const today = thisMonth && d === now.getDate();
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${d} ${MONTHS[m]}${s.trades ? `, ${money(s.usd)}` : ""}`}
                  onClick={() => soft(() => setDay(on ? undefined : d))}
                  style={{ ...(i === 0 ? { gridColumnStart: leadDays(y, m) + 1 } : {}), ...(on ? { viewTransitionName: "pnl-day" } : {}) }}
                  className={cn("flex aspect-square flex-col items-center justify-center rounded-lg transition-colors", s.trades ? tint(s.usd, on) : on ? "bg-muted" : "hover:bg-muted/50", on && (s.trades && s.usd > 0 ? "ring-2 ring-emerald-500/40" : s.trades && s.usd < 0 ? "ring-2 ring-red-500/40" : "ring-2 ring-ring"), today && !on && !s.trades && "ring-1 ring-border")}
                >
                  <span className={s.trades ? "" : "text-muted-foreground"}>{d}</span>
                  {s.trades ? <span className="hidden text-[10px] sm:block">{money(s.usd)}</span> : null}
                </button>
              );
            })}
          </div>
        </Section>
        <Section icon={Receipt} title={`Sells · ${scope}`} description="Best first." className="[view-transition-name:pnl-list]">
          {!shown.length ? (
            <Empty icon={Receipt}>No sells {day ? "this day" : "this month"}.</Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Coin</TableHead>
                  <TableHead className="text-right">Profit</TableHead>
                  <TableHead className="text-right">Return</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Sold for</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...shown]
                  .sort((a, b) => fillUsd(b) - fillUsd(a))
                  .map(f => (
                    <TableRow key={f.hash}>
                      <TableCell>
                        <a href={`https://basescan.org/tx/${f.hash}`} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                          {f.symbol}
                        </a>
                      </TableCell>
                      <TableCell className={cn("text-right tabular-nums", f.costKnown ? toneOf(f.pnl) : "text-muted-foreground")}>{f.costKnown ? money(fillUsd(f)) : "?"}</TableCell>
                      <TableCell className={cn("text-right tabular-nums", f.costKnown ? toneOf(f.pnl) : "text-muted-foreground")}>{f.costKnown && f.cost > 0 ? `${f.pnl >= 0 ? "+" : ""}${((f.pnl / f.cost) * 100).toFixed(0)}%` : "—"}</TableCell>
                      <TableCell className="hidden text-right text-muted-foreground tabular-nums sm:table-cell">{money(f.proceeds * f.ethUsd)}</TableCell>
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
