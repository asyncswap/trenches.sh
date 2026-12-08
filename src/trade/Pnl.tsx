import { useMemo, useRef, useState } from "react";
import { daysInMonth, fillUsd, inMonth, since, summarise, toFills, useAllTrades, type Fill } from "./ledger";
import { Calendar, money, MONTHS, toneOf } from "./Calendar";
import { useConnections } from "./connections";
import { EVM, EVM_KEYS, txUrl, type EvmKey } from "./chains";
import { Box, Key, useKeys } from "./ui";

const RANGES: [string, number][] = [["1D", 1], ["7D", 7], ["30D", 30], ["1Y", 365], ["ALL", Infinity]];
const STEPS: Record<string, number> = { h: -1, l: 1, k: -7, j: 7 };
const ROW = 24;
const WHOSE = ["all", "my wallet", "agent wallet"] as const;
const CHAINS = ["all chains", ...EVM_KEYS] as const;
type ChainPick = "all chains" | EvmKey;
const chainName = (c: ChainPick) => (c === "all chains" ? c : EVM[c].name);

const held = (s?: number) =>
  s === undefined ? "—" : s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m${s % 60}s` : s < 86_400 ? `${Math.floor(s / 3600)}h${Math.floor((s % 3600) / 60)}m` : `${Math.floor(s / 86_400)}d`;

const COLS = "grid grid-cols-[minmax(6rem,1fr)_5rem_4rem_5rem_5rem_4.5rem_4rem] gap-3";

const Row = ({ f }: { f: Fill }) => {
  const pct = f.cost > 0 ? (f.pnl / f.cost) * 100 : undefined;
  return (
    <a href={txUrl(f.hash, f.chain)} target="_blank" rel="noreferrer" className={`${COLS} hover:bg-muted/50`}>
      <span className="fade-x overflow-hidden whitespace-nowrap text-foreground">{f.symbol}</span>
      <span className={`text-right ${f.costKnown ? toneOf(f.pnl) : "text-brand"}`}>{f.costKnown ? money(fillUsd(f)) : "?"}</span>
      <span className={`text-right ${f.costKnown ? toneOf(f.pnl) : "text-muted-foreground"}`}>{pct === undefined ? "—" : `${pct >= 0 ? "+" : ""}${pct.toFixed(0)}%`}</span>
      <span className={`text-right ${f.costKnown ? "text-muted-foreground" : "text-brand"}`}>{f.costKnown ? money(f.cost * f.ethUsd) : "?"}</span>
      <span className="text-right text-muted-foreground">{money(f.proceeds * f.ethUsd)}</span>
      <span className="text-right text-sky-400">{held(f.heldSecs)}</span>
      <span className="text-right text-muted-foreground">{f.gas > 0 ? money(f.gas * f.ethUsd) : ""}</span>
    </a>
  );
};

const Pane = ({ title, fills, empty, list }: { title: string; fills: Fill[]; empty: string; list: (el: HTMLDivElement | null) => void }) => (
  <Box title={title} className="flex min-h-40 flex-col">
    <div ref={list} className="max-h-96 min-h-0 flex-1 overflow-auto lg:max-h-none lg:basis-0">
      <div className="min-w-[640px] tabular-nums">
        <div className={`${COLS} sticky top-0 z-10 bg-background text-sky-400 head-fade`}>
          {["coin", "profit", "return", "entry", "exit", "held", "gas"].map((h, i) => (
            <span key={h} className={i ? "text-right" : ""}>
              {h}
            </span>
          ))}
        </div>
        {fills.length ? fills.map(f => <Row key={f.hash} f={f} />) : <p className="text-muted-foreground">{empty}</p>}
      </div>
    </div>
  </Box>
);

export const Pnl = ({ onBack }: { onBack: () => void }) => {
  const every = useAllTrades();
  const { agents } = useConnections();
  const owned = agents.flatMap(a => a.wallet ?? []).join();
  const [whose, setWhose] = useState<(typeof WHOSE)[number]>("all");
  const [chain, setChain] = useState<ChainPick>("all chains");
  const fills = useMemo(() => {
    const onChain = chain === "all chains" ? every : every.filter(t => (t.chain ?? 8453) === EVM[chain].id);
    return toFills(whose === "all" || !owned ? onChain : onChain.filter(t => owned.includes(t.account.toLowerCase()) === (whose === "agent wallet")));
  }, [every, owned, whose, chain]);
  const now = new Date();
  const [month, setMonth] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [day, setDay] = useState<number>();
  const [range, setRange] = useState(1);
  const lists = useRef<(HTMLDivElement | null)[]>([]);

  const { y, m } = month;
  const days = daysInMonth(y, m);
  const thisMonth = y === now.getFullYear() && m === now.getMonth();
  const monthFills = useMemo(() => inMonth(fills, y, m), [fills, y, m]);
  const shown = day ? monthFills.filter(f => new Date(f.ts).getDate() === day) : monthFills;
  const focus = summarise(shown);
  const ranged = summarise(day && range === 0 ? shown : since(fills, RANGES[range]![1], now));
  const total = summarise(monthFills);
  const scope = day ? `${day} ${MONTHS[m]} ${y}` : `${MONTHS[m]} ${y}`;
  const best = [...shown].sort((a, b) => fillUsd(b) - fillUsd(a));
  const winners = [...best.filter(f => f.costKnown && f.pnl > 0), ...best.filter(f => !f.costKnown)];
  const losers = best.filter(f => f.costKnown && f.pnl < 0).reverse();

  const scroll = (by: number) => lists.current.forEach(el => el?.scrollBy({ top: by }));
  const top = () => lists.current.forEach(el => el?.scrollTo({ top: 0 }));
  const shift = (by: number) => {
    const d = new Date(y, m + by, 1);
    setMonth({ y: d.getFullYear(), m: d.getMonth() });
    setDay(undefined);
    top();
  };
  const pick = (d?: number) => {
    setDay(d);
    if (d) setRange(0);
    top();
  };
  const step = (by: number) => pick(day ? Math.max(1, Math.min(days, day + by)) : thisMonth ? now.getDate() : Math.max(1, Math.min(days, by > 0 ? by : days + 1 + by)));

  const act = (k: string): boolean | void => {
    if (k === "Escape" || k === "q") onBack();
    else if (k === "ArrowLeft") shift(-1);
    else if (k === "ArrowRight") shift(1);
    else if (k === "ArrowUp") scroll(-ROW);
    else if (k === "ArrowDown") scroll(ROW);
    else if (k === "PageUp") scroll(-10 * ROW);
    else if (k === "PageDown") scroll(10 * ROW);
    else if (k === "Home") top();
    else if (k in STEPS) step(STEPS[k]!);
    else if (/^[1-5]$/.test(k)) setRange(Number(k) - 1);
    else if (k === "Backspace") pick();
    else if (k === "w" && owned) setWhose(WHOSE[(WHOSE.indexOf(whose) + 1) % WHOSE.length]!);
    else if (k === "c") setChain(CHAINS[(CHAINS.indexOf(chain) + 1) % CHAINS.length]!);
    else if (k === "t") {
      setMonth({ y: now.getFullYear(), m: now.getMonth() });
      pick();
    } else return false;
  };
  useKeys(e => act(e.key), []);

  return (
    <>
      <div className="-mt-3 flex min-h-0 flex-1 flex-col gap-4 overflow-auto pt-3">
        <Box title={`PnL — ${MONTHS[m]} ${y}`} className="shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-x-6 tabular-nums">
            <span className="whitespace-nowrap">
              <span className="mr-2 text-brand">{RANGES[range]![0]}</span>
              <span className={toneOf(ranged.usd)}>{money(ranged.usd)}</span>
            </span>
            <span className="text-muted-foreground max-sm:order-last max-sm:w-full">
              {day ? `${MONTHS[m]} ${day}` : "MONTH"} · {focus.trades ? `${focus.wins}/${focus.trades} Wins · ${((focus.wins / focus.trades) * 100).toFixed(0)}% Win rate` : "no trades"}
            </span>
            <span className="whitespace-nowrap">
              <span className={toneOf(total.usd)}>{money(total.usd)}</span>
              <span className="ml-2 text-brand">MONTH</span>
            </span>
          </div>
          <div className="flex flex-wrap gap-x-4">
            {CHAINS.map(c => (
              <button key={c} type="button" aria-pressed={c === chain} onClick={() => setChain(c)} className={c === chain ? "text-foreground underline underline-offset-4" : "text-muted-foreground hover:text-foreground"}>
                {chainName(c)}
              </button>
            ))}
          </div>
          {owned ? (
            <div className="flex flex-wrap gap-x-4">
              {WHOSE.map(w => (
                <button key={w} type="button" aria-pressed={w === whose} onClick={() => setWhose(w)} className={w === whose ? "text-foreground underline underline-offset-4" : "text-muted-foreground hover:text-foreground"}>
                  {w}
                </button>
              ))}
            </div>
          ) : null}
        </Box>
        <Box title="Calendar" className="shrink-0">
          <Calendar fills={monthFills} y={y} m={m} day={day} onPick={pick} />
        </Box>
        <div className="grid shrink-0 gap-4 lg:min-h-40 lg:flex-1 lg:grid-cols-2">
          <Pane title={`Winners — ${scope}`} fills={winners} empty={`no winners in ${scope}`} list={el => void (lists.current[0] = el)} />
          <Pane title={`Losers — ${scope}`} fills={losers} empty={`no losers in ${scope}`} list={el => void (lists.current[1] = el)} />
        </div>
      </div>
      <footer className="border border-brand/70 px-3 py-2">
        <div className="fade-x flex gap-5 overflow-x-auto pr-6">
          <Key k="Esc" onClick={onBack}>back</Key>
          <Key k="←" onClick={() => shift(-1)} />
          <Key k="→" onClick={() => shift(1)}>month</Key>
          <Key k="h j k l">day</Key>
          {RANGES.map(([name], i) => (
            <Key key={name} k={String(i + 1)} onClick={() => setRange(i)}>
              <span className={i === range ? "text-foreground" : "text-muted-foreground"}>{name}</span>
            </Key>
          ))}
          <Key k="c" onClick={() => act("c")}>chain</Key>
          {owned ? <Key k="w" onClick={() => act("w")}>wallet</Key> : null}
          <Key k="↑ ↓">scroll</Key>
          <Key k="bksp" onClick={() => pick()}>whole month</Key>
          <Key k="t" onClick={() => act("t")}>today</Key>
        </div>
      </footer>
    </>
  );
};
