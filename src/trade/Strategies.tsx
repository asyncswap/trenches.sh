import { useEffect, useMemo, useState, type ReactNode } from "react";
import { backtest, FEE, HOLD, MIN_CANDLES, STRATEGIES, WARMUP, type Line } from "./backtest";
import { CANDLES, candleSeconds, type CandleSize } from "./candles";
import { fastCandles } from "../../worker/fast";
import { openLots, type LedgerTrade } from "./fills";
import { onHederaNet, poolCandles, type Candle } from "./market";
import { candleAt } from "./PriceChart";
import { Box, Field, num, pct, tone, usePoll } from "./ui";

const WETH = "0x4200000000000000000000000000000000000006";
const WETH_USDC = "0xd0b53d9277642d899df5c87a3966a349a798f224";
const SAUCE_HBAR = "0.0.2661057";
const HOUR = 3600;
const COLORS = ["var(--brand)", "var(--color-sky-400)"];
const W = 1000;
const H = 100;

const Chart = ({ coin, closes, lines, entries, exits, mine }: { coin: string; closes: number[]; lines: Line[]; entries: number[]; exits: number[]; mine: { i: number; hash: string; buy: boolean }[] }) => {
  const shown = closes.slice(WARMUP);
  const all = [...shown, ...lines.flatMap(l => l.values.slice(WARMUP))].filter(Number.isFinite);
  const [min, max] = [Math.min(...all), Math.max(...all)];
  const x = (i: number) => (i / (shown.length - 1)) * W;
  const y = (v: number) => H - ((v - min) / (max - min || 1)) * H;
  const path = (values: number[]) => values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(2)}`).join("");
  const mark = (i: number, buy: boolean) => (
    <span
      key={`${buy}${i}`}
      title={`${buy ? "buy" : "sell"} at $${Number(closes[i]!.toPrecision(5))}`}
      className={`absolute -translate-x-1/2 text-[11px] leading-none ${buy ? "translate-y-1 text-good" : "-translate-y-4 text-bad"}`}
      style={{ left: `${(x(i - WARMUP) / W) * 100}%`, top: `${y(closes[i]!)}%` }}
    >
      {buy ? "▲" : "▼"}
    </span>
  );
  return (
    <div className="min-w-0">
      <div className="relative my-4 h-32">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${coin} price with the strategy's lines, buys and sells`} className="absolute inset-0 size-full overflow-visible">
          <path d={path(shown)} fill="none" stroke="var(--muted-foreground)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          {lines.map((l, i) => (
            <path key={l.name} d={path(l.values.slice(WARMUP))} fill="none" stroke={COLORS[i]} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        {entries.map(i => mark(i, true))}
        {exits.map(i => mark(i, false))}
        {mine.map(m => (
          <span
            key={m.hash}
            title={`you ${m.buy ? "bought" : "sold"} here`}
            className={`absolute flex size-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center text-[11px] leading-none font-bold text-background ${m.buy ? "bg-good" : "bg-bad"}`}
            style={{ left: `${(x(m.i - WARMUP) / W) * 100}%`, top: `${y(closes[m.i]!)}%` }}
          >
            {m.buy ? "B" : "S"}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 text-muted-foreground">
        <span>{coin}</span>
        {lines.map((l, i) => (
          <span key={l.name} style={{ color: COLORS[i] }}>
            {l.name}
          </span>
        ))}
        <span className="text-good">▲ test buy</span>
        <span className="text-bad">▼ test sell</span>
        {mine.length ? <span><span className="bg-good px-1 font-bold text-background">B</span> <span className="bg-bad px-1 font-bold text-background">S</span> your trades</span> : null}
      </div>
    </div>
  );
};

export type Coin = { pool: string; symbol: string };

const load = async (coin: Coin | undefined, candle: CandleSize, hedera: boolean): Promise<Candle[]> => {
  if (hedera) return poolCandles(coin?.pool ?? SAUCE_HBAR, "hour", 1, 400, "base", true);
  const pool = coin?.pool ?? WETH_USDC;
  const seconds = candleSeconds(candle);
  if (seconds >= 60) return poolCandles(pool, "minute", seconds / 60, 400, coin ? "base" : WETH);
  const direct = await fastCandles(undefined, pool, seconds).catch(() => undefined);
  if (direct) return direct;
  const res = await fetch(`/api/candles?pool=${pool}&size=${candle}`);
  const body = await res.json();
  if (!res.ok) throw new Error(body.error);
  return body;
};

const span = (seconds: number) => (seconds >= 5 * 86_400 ? `${Math.round(seconds / 86_400)} days` : seconds < 7200 ? `${Math.round(seconds / 60)} minutes` : `${Math.round(seconds / 3600)} hours`);

export const CandlePicker = ({ value, onPick }: { value: CandleSize; onPick: (c: CandleSize) => void }) => (
  <span className="flex flex-wrap gap-x-4">
    {CANDLES.map(c => (
      <button key={c} type="button" onClick={() => onPick(c)} aria-pressed={c === value} className={c === value ? "text-foreground underline underline-offset-4" : "text-muted-foreground hover:text-foreground"}>
        {c}
      </button>
    ))}
  </span>
);

export const StrategyBox = ({ coin, initial, candle: given, picker = true, names, empty, mine = [] }: { coin?: Coin; mine?: LedgerTrade[]; initial?: string; candle?: CandleSize; picker?: boolean; names?: string[]; empty?: ReactNode }) => {
  const shown = names ? STRATEGIES.filter(s => names.includes(s.name)) : STRATEGIES;
  const [pickedName, setPicked] = useState(initial);
  const [own, setOwn] = useState<CandleSize>(given ?? "15m");
  useEffect(() => setPicked(initial), [initial]);
  useEffect(() => given && setOwn(given), [given]);
  const candle = picker ? own : (given ?? own);
  const hedera = onHederaNet();
  const seconds = hedera ? HOUR : candleSeconds(candle);
  const picked = Math.max(0, STRATEGIES.findIndex(s => s.name === (shown.some(v => v.name === pickedName) ? pickedName : shown[0]?.name)));
  const candles = usePoll(() => load(coin, candle, hedera), [coin?.pool, candle, hedera], Math.min(60_000, Math.max(5_000, seconds * 1000)));
  const closes = candles.value?.map(c => c.c);
  const tests = useMemo(() => (closes && closes.length >= MIN_CANDLES ? [...STRATEGIES, HOLD].map(s => backtest(s, closes)) : undefined), [candles.value]);
  const strategy = STRATEGIES[picked]!;
  const lot = hedera ? undefined : openLots(mine)[0];
  const marks = mine.flatMap(t => {
    const i = candles.value && candleAt(candles.value.map(c => c.t), seconds, t.ts);
    return i === undefined || i < WARMUP ? [] : [{ i, hash: t.hash, buy: t.side === "buy" }];
  });
  const result = tests?.[picked];
  const hold = tests?.[STRATEGIES.length];
  const symbol = coin?.symbol ?? (hedera ? "SAUCE" : "ETH");
  const busy = candles.error?.endsWith("429");
  if (!shown.length)
    return (
      <Box className="shrink-0" title="Strategies">
        <p className="text-muted-foreground">{empty}</p>
        <div className="mt-3 flex h-28 items-center justify-center border border-dashed border-border text-muted-foreground italic">the chart shows here</div>
      </Box>
    );
  return (
    <Box
      className="shrink-0"
      title={
        <span className="fade-x flex min-w-0 gap-4 overflow-x-auto whitespace-nowrap pr-6">
          Strategies
          {shown.map(s => (
            <button key={s.name} type="button" onClick={() => setPicked(s.name)} aria-pressed={s === strategy} className={s === strategy ? "text-foreground" : "text-muted-foreground hover:text-foreground"}>
              {s.name}
            </button>
          ))}
        </span>
      }
    >
      {picker && !hedera ? (
        <Field label="Candle">
          <CandlePicker value={candle} onPick={setOwn} />
        </Field>
      ) : null}
      {closes && result && hold ? (
        <div className="grid gap-x-8 lg:grid-cols-2">
          <div className="min-w-0">
            <Field label="Now" className={result.inNow ? "text-good" : "text-muted-foreground"}>{result.inNow ? "holding" : "out"}</Field>
            {lot ? (
              <Field label="You hold" className="whitespace-normal!">
                {num(lot.qty)} {symbol} <span className={tone(closes.at(-1)! - lot.costUsd / lot.qty)}>{pct((closes.at(-1)! / (lot.costUsd / lot.qty) - 1) * 100)}</span>
                {result.inNow ? null : <span className="ml-3 text-bad">{strategy.name} says sell</span>}
              </Field>
            ) : null}
            <Field label="Return" className={result.entries.length ? tone(result.returnPct) : "text-muted-foreground"}>{result.entries.length ? pct(result.returnPct) : "no trades"}</Field>
            <Field label="Buy and hold" className={tone(hold.returnPct)}>{pct(hold.returnPct)}</Field>
            <Field label="Wins">{result.entries.length ? `${result.wins} of ${result.entries.length}` : "—"}</Field>
            <Field label="Drawdown">{result.maxDrawdownPct.toFixed(1)}%</Field>
            <p className="text-muted-foreground">{strategy.rule}</p>
            <p className="text-muted-foreground">
              {symbol} over {span((closes.length - WARMUP) * seconds)}{hedera ? " on 1h candles" : ""}, {FEE * 100}% fee each way, price impact not counted
            </p>
          </div>
          <Chart coin={symbol} closes={closes} lines={strategy.lines(closes)} entries={result.entries} exits={result.exits} mine={marks} />
        </div>
      ) : (
        <p className={candles.error ? "text-bad" : "text-muted-foreground italic"}>
          {busy ? "market data is busy, trying again in a minute" : (candles.error ?? (closes ? "not enough trades at this candle size" : "running the strategies"))}
        </p>
      )}
    </Box>
  );
};
