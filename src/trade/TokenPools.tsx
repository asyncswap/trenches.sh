import { useEffect, useRef, useState } from "react";
import { poolsOfToken, usd, type Pool } from "./market";

const version = (dex: string) => dex.match(/v\d/)?.[0] ?? "";

export const TokenPools = ({ token, current, whole, onPick, onAll, onClose }: { token: string; current: string; whole: boolean; onPick: (p: Pool) => void; onAll: () => void; onClose: () => void }) => {
  const box = useRef<HTMLDivElement>(null);
  const [pools, setPools] = useState<Pool[]>();
  const [error, setError] = useState<string>();
  const [cursor, setCursor] = useState(0);

  useEffect(() => {
    let stopped = false;
    poolsOfToken(token.toLowerCase())
      .then(all => {
        if (stopped) return;
        const own = all.filter(p => p.base.address.toLowerCase() === token.toLowerCase()).sort((a, b) => b.liquidity - a.liquidity);
        setPools(own);
        setCursor(whole ? -1 : Math.max(0, own.findIndex(p => p.address === current)));
      })
      .catch(e => !stopped && setError((e as Error).message));
    return () => {
      stopped = true;
    };
  }, [token]);

  useEffect(() => {
    const click = (e: MouseEvent) => !box.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "p") (e.preventDefault(), e.stopImmediatePropagation(), onClose());
      else if (e.key === "ArrowDown") (e.preventDefault(), e.stopImmediatePropagation(), setCursor(c => Math.min((pools?.length ?? 1) - 1, c + 1)));
      else if (e.key === "ArrowUp") (e.preventDefault(), e.stopImmediatePropagation(), setCursor(c => Math.max(-1, c - 1)));
      else if (e.key === "Enter") (e.preventDefault(), e.stopImmediatePropagation(), cursor < 0 ? onAll() : pools?.[cursor] && onPick(pools[cursor]!));
    };
    addEventListener("mousedown", click);
    addEventListener("keydown", key, true);
    return () => {
      removeEventListener("mousedown", click);
      removeEventListener("keydown", key, true);
    };
  }, [pools, cursor]);

  return (
    <div ref={box} className="absolute top-6 left-0 z-30 w-[30rem] max-w-[calc(100vw-2rem)] border border-brand/70 bg-background p-2 text-foreground tabular-nums">
      <div className="mb-1 text-muted-foreground">Uniswap pools on Base, deepest first</div>
      <button type="button" onMouseEnter={() => setCursor(-1)} onClick={onAll} className={`grid w-full grid-cols-[1rem_minmax(0,1fr)] gap-2 px-1 text-left ${cursor === -1 ? "bg-brand/15" : ""}`}>
        <span className="text-brand">{whole ? "›" : ""}</span>
        <span>all pools, added up</span>
      </button>
      {error ? <p className="text-bad">{error}</p> : !pools ? <p className="text-muted-foreground italic">loading pools</p> : null}
      {pools?.map((p, i) => (
        <button
          key={p.address}
          type="button"
          onMouseEnter={() => setCursor(i)}
          onClick={() => onPick(p)}
          className={`grid w-full grid-cols-[1rem_minmax(0,1fr)_2.5rem_6rem_6rem] items-center gap-2 px-1 text-left ${i === cursor ? "bg-brand/15" : ""}`}
        >
          <span className="text-brand">{!whole && p.address === current ? "›" : ""}</span>
          <span className="fade-x overflow-hidden whitespace-nowrap">
            {p.base.symbol}
            <span className="text-muted-foreground">/{p.quote.symbol}</span>
          </span>
          <span className="text-brand">{version(p.dex)}</span>
          <span>liq {usd(p.liquidity)}</span>
          <span className="text-muted-foreground">vol {usd(p.volume.h24)}</span>
        </button>
      ))}
    </div>
  );
};
