import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { STRATEGIES } from "../trade/backtest";
import type { CandleSize } from "../trade/candles";
import { searchPools, tokenPool, usd, type Pool } from "../trade/market";
import { saveChatPlan, useChatPlan } from "../trade/chat";
import { X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { TokenIcon, usePoll } from "../trade/ui";
import { StrategyChart, useStrategyRun } from "./StrategyChart";

const UNI = "0xc3de830ea07524a0761646a6a4e4be0e114a3c83";
export const StrategyDemo = ({
  strategy: given,
  candle,
  preview,
}: {
  strategy: string;
  candle: CandleSize;
  preview?: boolean;
}) => {
  const [own, setOwn] = useState(
    STRATEGIES.some((s) => s.name === given) ? given : STRATEGIES[0]!.name,
  );
  const strategy = preview ? own : given;
  const [token, setToken] = useState(UNI);
  const found = usePoll(
    async () => {
      const pool = await tokenPool(token);
      if (!pool) throw new Error("No pool found for this coin.");
      return pool;
    },
    [token],
    300_000,
  );
  const shown = found.value;
  const run = useStrategyRun(shown?.address, candle, strategy, !shown);
  const picked = run.picked;
  return (
    <div className="grid gap-3">
      <TradeCoins onShow={setToken} />
      <Card className="gap-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <TokenIcon
              token={shown?.base ?? { symbol: "UNI" }}
              className="size-6"
            />
            <span className="font-medium">{shown?.base.symbol ?? ""}</span>
            <span className="fade-x min-w-0 overflow-hidden text-sm whitespace-nowrap text-muted-foreground">
              {shown?.base.name ?? ""}
            </span>
          </div>
          {preview ? (
            <div className="flex flex-wrap gap-1">
              {STRATEGIES.map((s) => (
                <Button
                  key={s.name}
                  size="sm"
                  variant={s.name === own ? "outline" : "ghost"}
                  className={s.name === own ? "" : "text-muted-foreground"}
                  onClick={() => setOwn(s.name)}
                >
                  {s.name}
                </Button>
              ))}
            </div>
          ) : (
            <span className="text-xs text-muted-foreground">
              {picked
                ? `${picked.name} on ${candle} candles`
                : "AI picks has no fixed rule to test"}
            </span>
          )}
        </div>
        {!picked ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Pick a strategy to see where it would buy and sell.
          </p>
        ) : found.error ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {found.error}
          </p>
        ) : (
          <StrategyChart run={run} symbol={shown?.base.symbol} />
        )}
      </Card>
    </div>
  );
};

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

const TradeCoins = ({ onShow }: { onShow: (pool: string) => void }) => {
  const plan = useChatPlan();
  const coins = plan.coins ?? [];
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [hints, setHints] = useState<Pool[]>([]);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const [hintsFor, setHintsFor] = useState("");
  useEffect(() => {
    const q = text.trim();
    if (q.length < 2 || ADDRESS.test(q)) return setHints([]);
    let live = true;
    const id = setTimeout(async () => {
      const found = await searchPools(q).catch(() => []);
      const seen = new Set<string>();
      if (!live) return;
      setHintsFor(q);
      setHints(
        found
          .filter((p) => !seen.has(p.base.address) && seen.add(p.base.address))
          .slice(0, 6),
      );
      setAt(0);
    }, 250);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [text]);
  const pick = (found: Pool) => {
    const next = {
      token: found.base.address.toLowerCase(),
      symbol: found.base.symbol,
      pool: found.address.toLowerCase(),
    };
    if (!coins.some((c) => c.token === next.token))
      saveChatPlan({ coins: [...coins, next].slice(0, 10) });
    onShow(next.token);
    setText("");
    setHints([]);
    setOpen(false);
  };
  const add = async () => {
    const q = text.trim();
    if (!q || busy) return;
    if (open && hintsFor === q && hints[at]) return pick(hints[at]!);
    setBusy(true);
    setError(undefined);
    try {
      const found = ADDRESS.test(q)
        ? await tokenPool(q)
        : (await searchPools(q))[0];
      if (!found) throw new Error("No pool found for that token.");
      pick(found);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <div className="grid gap-2">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <div className="relative flex-1">
          <Input
            value={text}
            onChange={(e) => (setText(e.target.value), setOpen(true))}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onKeyDown={(e) => {
              if (!open || !hints.length) return;
              if (e.key === "ArrowDown")
                (e.preventDefault(), setAt((i) => (i + 1) % hints.length));
              else if (e.key === "ArrowUp")
                (e.preventDefault(),
                  setAt((i) => (i + hints.length - 1) % hints.length));
              else if (e.key === "Escape") setOpen(false);
            }}
            role="combobox"
            aria-expanded={open && hints.length > 0}
            aria-autocomplete="list"
            autoComplete="off"
            placeholder="Token address or symbol for your agent to trade"
            aria-label="Token to trade"
            className="h-9"
          />
          {open && hints.length ? (
            <div
              role="listbox"
              className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
            >
              {hints.map((p, i) => (
                <button
                  key={p.base.address}
                  type="button"
                  role="option"
                  aria-selected={i === at}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setAt(i)}
                  onClick={() => pick(p)}
                  className={cn(
                    "flex w-full min-w-0 items-center gap-2.5 rounded-sm px-2 py-1.5 text-left text-sm",
                    i === at && "bg-accent",
                  )}
                >
                  <TokenIcon token={p.base} className="size-5" />
                  <span className="font-medium">{p.base.symbol}</span>
                  <span className="fade-x min-w-0 flex-1 overflow-hidden whitespace-nowrap text-muted-foreground">
                    {p.base.name}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {usd(p.liquidity)} liq
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <Button type="submit" variant="outline" disabled={busy || !text.trim()}>
          {busy ? "Finding" : "Add"}
        </Button>
      </form>
      {error ? (
        <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
      ) : null}
      {coins.length ? (
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          {coins.map((c) => (
            <Badge key={c.token} variant="secondary" className="gap-1 pr-1">
              <button
                type="button"
                onClick={() => onShow(c.token)}
                className="hover:underline"
              >
                {c.symbol}
              </button>
              <button
                type="button"
                aria-label={`Remove ${c.symbol}`}
                onClick={() =>
                  saveChatPlan({
                    coins: coins.filter((x) => x.token !== c.token),
                  })
                }
                className="rounded-full p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3" />
              </button>
            </Badge>
          ))}
        </div>
      ) : null}
    </div>
  );
};
