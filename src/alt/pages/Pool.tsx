import { useState } from "react";
import { Activity, ArrowDownToLine, ArrowLeft, ArrowUpFromLine, ExternalLink, Info, LineChart, TriangleAlert } from "lucide-react";
import { formatUnits, parseEther } from "viem";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { FLAG_TEXT, flags, type Flag } from "../../trade/discover";
import { costOfEth, isEthPool, tradedCoin } from "../../trade/ethPool";
import { ago, explorer, poolByAddress, poolTrades, priceText, usd, type Pool } from "../../trade/market";
import { tradeOn } from "../../trade/Trade";
import { num, TokenIcon, usePoll, useStored } from "../../trade/ui";
import { openLogin, useBalances, useWallet } from "../../trade/wallet";
import { Change, Empty, Rows, Section, Side, showToast } from "../bits";
import { FRAMES, Picks, STRATEGY_NAMES, StrategyChart, useChartStrategy, useStrategyRun } from "../StrategyChart";
import { back, vt } from "../nav";
import { poolCache } from "./Markets";

const FRAME_IDS = FRAMES.map(f => f.id);
const SIZES = ["0.001", "0.005", "0.01", "0.05"];
const PCTS = [25, 50, 100];
const WARN: Flag[] = ["suspect", "thin", "dumping"];

const login = () => {
  try {
    openLogin();
  } catch (e) {
    showToast({ tone: "bad", text: (e as Error).message });
  }
};

const TradeCard = ({ pool }: { pool: Pool }) => {
  const { account } = useWallet();
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [size, setSize] = useStored("trenches.alt.size", "0.001");
  const [pctOf, setPct] = useState(50);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const balances = useBalances(account, pool.base.address, refresh);
  const coin = tradedCoin(pool);
  const eth = isEthPool(pool);
  const held = balances ? Number(formatUnits(balances.token, pool.base.decimals)) : undefined;
  const run = async () => {
    if (!account) return login();
    const amount = side === "buy" ? (eth ? costOfEth(pool, size) : parseEther(size || "0")) : eth ? parseEther(size || "0") : balances ? (balances.token * BigInt(pctOf)) / 100n : 0n;
    setBusy(true);
    await tradeOn(pool, side, amount, account, () => setRefresh(n => n + 1));
    setBusy(false);
  };
  return (
    <Card className="gap-4 py-5">
      <CardContent className="grid gap-4 px-5">
        <Tabs value={side} onValueChange={v => setSide(v as "buy" | "sell")}>
          <TabsList className="w-full">
            <TabsTrigger value="buy" className="data-[state=active]:text-emerald-700 dark:data-[state=active]:text-emerald-400">Buy</TabsTrigger>
            <TabsTrigger value="sell" className="data-[state=active]:text-red-600 dark:data-[state=active]:text-red-400">Sell</TabsTrigger>
          </TabsList>
        </Tabs>
        {side === "buy" || eth ? (
          <div className="grid gap-2">
            <label className="text-sm text-muted-foreground" htmlFor="alt-size">
              Amount in ETH
            </label>
            <Input id="alt-size" inputMode="decimal" value={size} onChange={e => setSize(e.target.value.replace(/[^\d.]/g, ""))} />
            <div className="grid grid-cols-4 gap-2">
              {SIZES.map(s => (
                <Button key={s} size="sm" variant={s === size ? "outline" : "secondary"} onClick={() => setSize(s)}>
                  {s}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid gap-2">
            <span className="text-sm text-muted-foreground">Share of what you hold</span>
            <div className="grid grid-cols-3 gap-2">
              {PCTS.map(p => (
                <Button key={p} size="sm" variant={p === pctOf ? "outline" : "secondary"} onClick={() => setPct(p)}>
                  {p}%
                </Button>
              ))}
            </div>
          </div>
        )}
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">You hold</span>
          <span className="tabular-nums">{!account ? "—" : held === undefined ? <Skeleton className="h-4 w-16" /> : `${num(held, 4)} ${pool.base.symbol}`}</span>
        </div>
        <Button size="lg" disabled={busy} onClick={run} className={side === "buy" ? "bg-emerald-600 text-white hover:bg-emerald-600/90" : "bg-red-600 text-white hover:bg-red-600/90"}>
          {side === "buy" ? <ArrowDownToLine /> : <ArrowUpFromLine />}
          {!account ? "Log in to trade" : busy ? "Working" : `${side === "buy" ? "Buy" : "Sell"} ${coin.symbol}`}
        </Button>
      </CardContent>
    </Card>
  );
};

const Tape = ({ pool }: { pool: Pool }) => {
  const tape = usePoll(() => poolTrades(pool.address, pool.base.address), [pool.address], 10_000);
  return (
    <Section icon={Activity} title="Recent trades" description="Every swap in this pool, newest first." className="lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
      {!tape.value ? (
        <Rows n={5} />
      ) : !tape.value.length ? (
        <Empty icon={Activity}>No trades yet.</Empty>
      ) : (
        <div className="scroll-fade max-h-[28rem] overflow-y-auto overscroll-contain lg:max-h-none lg:min-h-0 lg:flex-1">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Side</TableHead>
              <TableHead className="text-right">Value</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Amount</TableHead>
              <TableHead className="text-right">When</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tape.value.slice(0, 100).map((t, i) => (
              <TableRow key={t.hash + t.kind + i}>
                <TableCell>
                  <Side side={t.kind} />
                </TableCell>
                <TableCell className="text-right tabular-nums">{usd(t.usd)}</TableCell>
                <TableCell className="hidden text-right tabular-nums sm:table-cell">{num(t.baseAmount, 4)}</TableCell>
                <TableCell className="text-right text-muted-foreground">
                  <a href={explorer("tx", t.hash)} target="_blank" rel="noreferrer" className="hover:text-foreground">
                    {ago(t.at)}
                  </a>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        </div>
      )}
    </Section>
  );
};

const SPANS = [
  { id: "m5", label: "5m" },
  { id: "h1", label: "1h" },
  { id: "h6", label: "6h" },
  { id: "h24", label: "24h" },
] as const;

const Split = ({ label, left, right, money, note }: { label: [string, string]; left: number; right: number; money?: boolean; note?: string }) => {
  const total = left + right;
  const share = total ? (left / total) * 100 : 50;
  const show = (n: number) => (money ? usd(n) : n.toLocaleString("en-US"));
  return (
    <div className="grid gap-1">
      <div className="flex justify-between text-sm tabular-nums">
        <span>
          <span className="text-muted-foreground">{label[0]}</span> {show(left)}
        </span>
        <span>
          {show(right)} <span className="text-muted-foreground">{label[1]}</span>
        </span>
      </div>
      <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-full">
        <span className="rounded-full bg-emerald-500" style={{ width: `${share}%` }} />
        <span className="flex-1 rounded-full bg-red-500" />
      </div>
      {note ? <span className="text-xs text-muted-foreground">{note}</span> : null}
    </div>
  );
};

const Stats = ({ pool }: { pool: Pool }) => {
  const [span, setSpan] = useState<(typeof SPANS)[number]["id"]>("h24");
  const tx = pool.txns[span];
  const vol = pool.volume[span] ?? 0;
  const tape = usePoll(() => poolTrades(pool.address, pool.base.address), [pool.address], 10_000).value;
  const since = Date.now() - { m5: 5, h1: 60, h6: 360, h24: 1440 }[span] * 60_000;
  const inSpan = (tape ?? []).filter(t => Date.parse(t.at) >= since);
  const sum = (k: "buy" | "sell") => inSpan.filter(t => t.kind === k).reduce((a, t) => a + t.usd, 0);
  const partial = tape && tape.length && Date.parse(tape[tape.length - 1]!.at) > since;
  return (
    <section className="grid gap-3 max-lg:order-6">
      <div className="grid grid-cols-4 gap-1 rounded-xl bg-muted p-1">
        {SPANS.map(s => {
          const c = pool.change[s.id] ?? 0;
          return (
            <button key={s.id} type="button" onClick={() => setSpan(s.id)} className={cn("grid gap-0.5 rounded-lg py-1.5 text-center transition-colors", span === s.id ? "bg-background shadow-sm" : "hover:bg-background/50")}>
              <span className="text-xs text-muted-foreground">{s.label}</span>
              <span className={cn("text-sm tabular-nums", c >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-600 dark:text-red-400")}>
                {c >= 0 ? "+" : ""}
                {c.toFixed(1)}%
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">Volume</span>
        <span className="tabular-nums">{usd(vol)}</span>
      </div>
      {tx ? (
        <>
          <Split label={["Buys", "Sells"]} left={tx.buys} right={tx.sells} />
          {tape ? <Split label={["Buy volume", "Sell volume"]} left={sum("buy")} right={sum("sell")} money note={partial ? `From the last ${tape.length} trades` : undefined} /> : null}
          <Split label={["Buyers", "Sellers"]} left={tx.buyers} right={tx.sellers} />
        </>
      ) : null}
    </section>
  );
};

export const PoolPage = ({ id }: { id: string }) => {
  const fetched = usePoll(() => poolByAddress(id), [id], 30_000);
  const pool = fetched.value ?? poolCache.get(id);
  const [storedFrame, setFrame] = useStored("trenches.alt.frame", "15m");
  const frame = (FRAME_IDS as string[]).includes(storedFrame) ? (storedFrame as (typeof FRAME_IDS)[number]) : "15m";
  const [strategy, setStrategy] = useChartStrategy();
  const run = useStrategyRun(pool?.address, frame, strategy, !pool);
  const warn = pool ? flags(pool).filter(x => WARN.includes(x)) : [];
  return (
    <div className="alt-fill lg:flex lg:h-full lg:flex-col">
      <Button variant="ghost" size="sm" className="-ml-2 mb-4 self-start text-muted-foreground" onClick={() => back("/alt/markets")}>
        <ArrowLeft />
        Markets
      </Button>
      {!pool ? (
        fetched.error || fetched.value === null ? (
          <Empty>This pool did not load.</Empty>
        ) : (
          <div className="space-y-4">
            <Skeleton className="h-14 w-64" />
            <Skeleton className="h-72 w-full" />
          </div>
        )
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-4 pb-6">
            <span style={vt("icon", pool.address)} className="rounded-full">
              <TokenIcon token={pool.base} className="size-14" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 style={vt("sym", pool.address)} className="text-2xl font-semibold tracking-tight">
                  {pool.base.symbol}
                </h1>
                <Badge variant="secondary">
                  {pool.quote.symbol} · {pool.dex.match(/v\d/)?.[0] ?? pool.dex}
                </Badge>
              </div>
              <p className="fade-x overflow-hidden text-sm whitespace-nowrap text-muted-foreground">{pool.base.name}</p>
            </div>
            <div className="text-right">
              <div className="text-2xl font-semibold tabular-nums">{priceText(pool.priceUsd)}</div>
              <Change value={pool.change.h24} />
            </div>
          </div>
          {warn.length ? (
            <div className="mb-6 flex gap-3 rounded-xl border border-foreground/30 bg-muted/40 p-4 text-sm">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              <div>{warn.map(w => FLAG_TEXT[w]).join(" ")}</div>
            </div>
          ) : null}
          <div className="grid gap-6 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-6 max-lg:contents lg:min-h-0">
              <Section className="max-lg:order-1" icon={LineChart} title="Chart" action={<Picks items={FRAME_IDS} value={frame} onPick={setFrame} />}>
                <div className="grid gap-3">
                  <Picks items={STRATEGY_NAMES} value={strategy} onPick={setStrategy} className="scroll-fade-x -mx-1 flex-nowrap overflow-x-auto px-1" />
                  <StrategyChart run={run} symbol={pool.base.symbol} stats={false} height="h-72" view={`${pool.address}-${frame}`} />
                </div>
              </Section>
              <div className="min-w-0 max-lg:order-4 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
                <Tape pool={pool} />
              </div>
            </div>
            <div className="grid content-start gap-6 max-lg:contents lg:scroll-fade lg:-mx-1 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:px-1 lg:pb-4">
              <div className="max-lg:order-2">
                <TradeCard pool={pool} />
              </div>
              <Section icon={Info} title="About" className="max-lg:order-5">
                <dl className="grid gap-2 text-sm">
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Market cap</dt>
                    <dd className="tabular-nums">{pool.marketCap ? usd(pool.marketCap) : "—"}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Liquidity</dt>
                    <dd className="tabular-nums">{usd(pool.liquidity)}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Opened</dt>
                    <dd>{ago(pool.createdAt)} ago</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Pool</dt>
                    <dd>
                      <a href={explorer("address", pool.address)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">
                        basescan <ExternalLink className="size-3" />
                      </a>
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Coin</dt>
                    <dd>
                      <a href={explorer("token", pool.base.address)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">
                        basescan <ExternalLink className="size-3" />
                      </a>
                    </dd>
                  </div>
                </dl>
              </Section>
              <Stats pool={pool} />
            </div>
          </div>
        </>
      )}
    </div>
  );
};
