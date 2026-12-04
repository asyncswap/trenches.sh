import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { flags, rank, sortPools } from "./discover";
import { onHederaNet, priceText, searchPools, usd, type Pool } from "./market";
import { TokenIcon, pct, tone } from "./ui";

const ANY = { minLiquidity: 0, maxAge: "any", pair: "any", hideMajors: false } as const;

export const NAV_SEARCH = "trenches-nav-search";

export const NavSearch = ({ onOpen }: { onOpen: (p: Pool) => void }) => {
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [results, setResults] = useState<Pool[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [cursor, setCursor] = useState(0);
  const [rect, setRect] = useState<DOMRect>();

  useEffect(() => {
    const q = query.trim();
    if (!q) return (setResults([]), setState("idle"));
    setState("loading");
    let stopped = false;
    const id = setTimeout(() => {
      searchPools(q)
        .then(pools => {
          if (stopped) return;
          setResults(sortPools(rank(pools, "top", ANY), { key: "liq", desc: true }).slice(0, 8));
          setCursor(0);
          setState("idle");
        })
        .catch(() => !stopped && setState("error"));
    }, 300);
    return () => {
      stopped = true;
      clearTimeout(id);
    };
  }, [query]);

  useEffect(() => {
    if (!focused) return;
    const place = () => input.current && setRect(input.current.getBoundingClientRect());
    place();
    addEventListener("resize", place);
    addEventListener("scroll", place, true);
    return () => {
      removeEventListener("resize", place);
      removeEventListener("scroll", place, true);
    };
  }, [focused]);

  const pick = (p: Pool) => {
    onOpen(p);
    setQuery("");
    input.current?.blur();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") (e.preventDefault(), setCursor(c => Math.min(results.length - 1, c + 1)));
    else if (e.key === "ArrowUp") (e.preventDefault(), setCursor(c => Math.max(0, c - 1)));
    else if (e.key === "Enter" && results[cursor]) (e.preventDefault(), pick(results[cursor]!));
    else if (e.key === "Escape") (setQuery(""), input.current?.blur());
  };

  const open = focused && query.trim() && rect;

  return (
    <label className="flex items-center gap-1">
      <span className="text-brand">[/]</span>
      <input
        ref={input}
        id={NAV_SEARCH}
        type="search"
        name="nav-pool-search"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        data-1p-ignore
        data-lpignore="true"
        value={query}
        onChange={e => setQuery(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        onKeyDown={onKey}
        placeholder="search"
        className="w-[7ch] bg-transparent text-foreground outline-none transition-[width] placeholder:text-muted-foreground focus:w-[22ch]"
      />
      {open
        ? createPortal(
            <div style={{ top: rect.bottom + 6, left: Math.min(rect.left - 28, innerWidth - 528) }} className="fixed z-40 w-[32rem] max-w-[calc(100vw-1rem)] border border-brand/70 bg-background p-2 font-mono text-[14px] leading-6 tabular-nums">
              {state === "loading" && !results.length ? <p className="text-muted-foreground italic">searching</p> : null}
              {state === "error" ? <p className="text-bad">Search failed. Try again in a moment.</p> : null}
              {state === "idle" && !results.length ? <p className="text-muted-foreground">{onHederaNet() ? "No SaucerSwap pairs on Hedera testnet for that." : "No Uniswap pairs on Base for that."}</p> : null}
              {results.map((p, i) => (
                <button
                  key={p.address}
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => pick(p)}
                  onMouseEnter={() => setCursor(i)}
                  className={`grid w-full grid-cols-[minmax(0,1fr)_6rem_6rem_4.5rem] items-center gap-3 px-1 text-left ${i === cursor ? "bg-brand/15" : ""}`}
                >
                  <span className="fade-x flex min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap">
                    <TokenIcon token={p.base} />
                    <span className="text-foreground">{p.base.symbol}</span>
                    <span className="text-muted-foreground"> {p.base.name}</span>
                    {flags(p).includes("thin") ? <span className="ml-2 text-bad">thin</span> : null}
                  </span>
                  <span>{priceText(p.priceUsd)}</span>
                  <span className="text-muted-foreground">liq {usd(p.liquidity)}</span>
                  <span className={tone(p.change.h24)}>{pct(p.change.h24)}</span>
                </button>
              ))}
            </div>,
            document.body,
          )
        : null}
    </label>
  );
};
