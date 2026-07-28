import { Check, Copy, Menu, Monitor, Moon, Sun, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import "./index.css";

import pons from "./assets/pons.png";
import pump from "./assets/pump.png";
import robinhood from "./assets/robinhood.png";
import solana from "./assets/solana.png";
import uniswap from "./assets/uniswap.png";

/**
 * Fades and lifts its children the first time they scroll into view.
 *
 * Once only — content that re-animates every time it passes the viewport turns
 * a scroll back up into a light show.
 */
function Reveal({
  children,
  delay = 0,
  className = "",
}: {
  children: React.ReactNode;
  /** Milliseconds, for staggering a group. */
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      // A little inset so it fires as the element clears the fold, not the
      // instant its first pixel appears.
      { rootMargin: "0px 0px -10% 0px", threshold: 0.05 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      data-shown={shown}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
      className={`reveal ${className}`}
    >
      {children}
    </div>
  );
}

/**
 * A keycap you can press — with the mouse, or by pressing the key itself. It
 * does what the app does: sends the order, which lands on the tape behind it
 * marked as yours.
 */
function TradeKey({ k, side }: { k: string; side: "buy" | "sell" }) {
  const [down, setDown] = useState(false);

  const fire = () =>
    window.dispatchEvent(new CustomEvent("trenches:trade", { detail: side }));

  useEffect(() => {
    const typing = () => {
      const el = document.activeElement;
      return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
    };
    const onDown = (e: KeyboardEvent) => {
      if (e.key !== k || e.metaKey || e.ctrlKey || e.altKey || typing()) return;
      // The cap stays down for as long as the key is held, like the real one.
      setDown(true);
      // Auto-repeat holds the key down; it should not fire a hundred orders.
      if (!e.repeat) fire();
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key === k) setDown(false);
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    // A window that loses focus mid-hold never sees the keyup.
    window.addEventListener("blur", () => setDown(false));
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
    };
  }, [k, side]);

  return (
    <kbd
      role="button"
      tabIndex={0}
      aria-label={`Press ${k} to send a ${side}`}
      data-down={down || undefined}
      onPointerDown={() => {
        setDown(true);
        fire();
      }}
      onPointerUp={() => setDown(false)}
      onPointerLeave={() => setDown(false)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          setDown(true);
          fire();
        }
      }}
      onKeyUp={() => setDown(false)}
      className="keycap cursor-pointer"
    >
      {k}
    </kbd>
  );
}

/**
 * A shell command, shown the way it looks in the terminal — with a copy button,
 * because a command nobody can copy is a command they will mistype.
 */
function Cmd({ children, tbd }: { children: string; tbd?: boolean }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(children);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard is permission-gated and can simply refuse; the command is
      // still selectable by hand, so failing quietly is the right outcome.
    }
  };

  return (
    <code className="flex items-center gap-2.5 rounded border border-border bg-card px-3.5 py-2.5 text-[0.9rem]">
      <span className="shrink-0 text-brand">$</span>
      <span className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap">{children}</span>

      {tbd ? (
        <span className="shrink-0 rounded-sm border border-border px-1.5 py-px text-[10px] tracking-wider text-muted-foreground uppercase">
          tbd
        </span>
      ) : (
        <button
          type="button"
          onClick={copy}
          aria-label={copied ? "Copied" : `Copy: ${children}`}
          className="shrink-0 text-muted-foreground transition-colors hover:text-brand"
        >
          {copied ? <Check className="h-4 w-4 text-good" /> : <Copy className="h-4 w-4" />}
        </button>
      )}
    </code>
  );
}

/** Chains and protocols the app trades, in the order you meet them. Entries
 *  marked `soon` are announced, not shipped — they read dimmed and say so, so
 *  the band never implies you can trade something you cannot. */
const PROTOCOLS: { name: string; src?: string; soon?: boolean }[] = [
  { name: "Uniswap V3", src: uniswap },
  { name: "Uniswap V4", src: uniswap },
  { name: "pons.family", src: pons },
  { name: "pump.fun", src: pump },
  { name: "PumpSwap AMM", src: pump },
  { name: "Bankr", soon: true },
  { name: "Clanker", soon: true },
  { name: "Four Meme", soon: true },
  { name: "Hyperliquid", soon: true },
];

function MarqueeItem({
  name,
  src,
  soon,
  clone,
}: {
  name: string;
  src?: string;
  soon?: boolean;
  clone?: boolean;
}) {
  return (
    <span
      // The duplicate exists only to make the loop seamless, so it is hidden
      // from screen readers rather than read out twice.
      aria-hidden={clone || undefined}
      className={`flex shrink-0 items-center gap-2.5 border-r border-border px-5 py-2 ${
        soon ? "opacity-45" : ""
      }`}
    >
      {src && (
        <span className="flex h-[22px] shrink-0 items-center justify-center rounded-sm bg-foreground/5 px-1.5">
          <img src={src} alt={clone ? "" : name} className="block h-3.5 w-auto" />
        </span>
      )}
      <span className="whitespace-nowrap text-xs text-foreground">{name}</span>
      {soon && (
        <span className="rounded-sm border border-border px-1.5 py-px text-[10px] tracking-wider text-muted-foreground uppercase">
          soon
        </span>
      )}
    </span>
  );
}

/**
 * Drop a screenshot of the running TUI in here and it replaces the mock:
 *
 *   import shot from "./assets/screenshot.png";
 *   <TerminalPreview src={shot} />
 *
 * Until then the mock stands in, so the layout is already the right shape and
 * nothing has to be redesigned around the real image later.
 */
type Trade = {
  id: number;
  at: number;
  buy: boolean;
  eth: number;
  cap: number;
  fresh?: boolean;
  /** Sent from a keycap — the app marks your own fills the same way. */
  mine?: boolean;
};

/** Hard ceiling on the tape, by breakpoint. Rows are cheap, but each is a DOM
 *  node that re-renders every second for its age — and on a medium screen the
 *  panel is short enough that a long tape just reads as a wall. */
const MAX_ROWS = 40;
const rowCap = () => (window.innerWidth >= 1280 ? MAX_ROWS : 15);

/** $1.07M / $912K — the way the app compacts a cap. */
const usd = (n: number) =>
  n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(2)}M` : `$${Math.round(n / 1000)}K`;

/** Market cap drifts with the flow: buys lift it, sells knock it back. */
let cap = 1_070_000;

const newTrade = (buy = Math.random() > 0.45, fresh = false): Trade => {
  const eth = Math.random() * 2.1 + 0.02;
  cap = Math.max(120_000, cap + eth * (buy ? 9_400 : -7_100));
  return { id: Math.random(), at: Date.now(), buy, eth, cap, fresh };
};

/**
 * The hero panel, running.
 *
 * A still of a trading dashboard says nothing about the thing that matters —
 * that it moves. So the tape fills, latency wobbles, the block advances and the
 * position follows the prints, each on its own clock the way it would on-chain.
 */
function LiveDashboard() {
  const [trades, setTrades] = useState<Trade[]>(() =>
    Array.from({ length: MAX_ROWS }, (_, i) => ({ ...newTrade(), at: Date.now() - i * 1500 })),
  );
  const [ms, setMs] = useState(42);
  const [block, setBlock] = useState(8_412_993);
  const [pooled, setPooled] = useState(42.85);
  // How many rows the box can actually show. Measured, not guessed: a fixed
  // count fills the frame at one window size and leaves a gap at every other.
  const box = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState(28);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const [balance, setBalance] = useState(0.482);
  const [realized, setRealized] = useState(0.0184);
  const [, tick] = useState(0);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout>;
    const measure = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const row = 28; // px per row at this type size and padding
        const next = Math.min(rowCap(), Math.max(10, Math.ceil(el.clientHeight / row) + 3));
        setRows((prev) => (prev === next ? prev : next));
      }, 120);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    // The cap depends on viewport width, which the box's own size may not
    // change — so watch the window too, or crossing xl leaves a stale cap.
    window.addEventListener("resize", measure);
    return () => {
      clearTimeout(timer);
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  // Top the buffer up whenever the box grows, so the tape is full immediately
  // rather than filling in over the first half-minute.
  useEffect(() => {
    setTrades((prev) =>
      prev.length >= rows
        ? prev
        : [
            ...prev,
            ...Array.from({ length: Math.max(0, Math.min(rows, rowCap()) - prev.length) }, (_, i) => ({
              ...newTrade(),
              at: Date.now() - (prev.length + i) * 1500,
            })),
          ].slice(0, rowCap()),
    );
  }, [rows]);

  useEffect(() => {
    // Someone who asked for less motion should not get a dashboard that never
    // stops twitching.
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const ages = setInterval(() => tick((n) => n + 1), 1000);
    const blocks = setInterval(
      () => setBlock((b) => b + 2 + Math.floor(Math.random() * 15)),
      2000,
    );
    const latency = setInterval(() => setMs(28 + Math.round(Math.random() * 64)), 1500);

    // A keycap press prints an order of your own, marked the way the app marks
    // yours, and moves the position with it.
    const onTrade = (e: Event) => {
      const side = (e as CustomEvent).detail as "buy" | "sell" | "dump";
      const buy = side === "buy";
      const t = { ...newTrade(buy, true), mine: true };
      // A dump is the whole position, so it prints larger than a slice.
      if (side === "dump") t.eth = Math.max(t.eth, 1.4 + Math.random());
      setTrades((prev) => [t, ...prev].slice(0, rowCap()));
      setPooled((p) => Math.max(8, p + t.eth * (buy ? 0.9 : -0.4)));
      setBalance((b) => Math.min(9, b + t.eth * (buy ? 0.012 : 0.035)));
      setRealized((r) => r + t.eth * (buy ? 0.004 : 0.011));
    };
    window.addEventListener("trenches:trade", onTrade);

    const tape = setInterval(() => {
      // Trades arrive in bursts, not on a metronome: a block lands and several
      // swaps print at once. Mostly one or two, sometimes a flurry of a dozen.
      const r = Math.random();
      const burst = r < 0.5 ? 1 : r < 0.72 ? 2 : r < 0.86 ? 4 : r < 0.95 ? 8 : 12;

      // A real flurry is usually one-sided — everyone piling in, or everyone
      // getting out — so a burst leans hard to one side rather than alternating
      // green and red, which is what a random tape gives you and a real one
      // never does.
      const sweep = Math.random() > 0.5;
      const batch = Array.from({ length: burst }, () =>
        newTrade(burst > 2 ? (Math.random() > 0.2 ? sweep : !sweep) : undefined, true),
      );

      // Deep enough to fill the panel: the tape should look like it is running
      // out of room, not like eleven rows and a lot of empty frame.
      setTrades((prev) => [...batch, ...prev].slice(0, rowCap()));

      // Everything downstream follows the prints, so the numbers agree with
      // the tape instead of drifting independently of it.
      const eth = (f: (t: Trade) => number) => batch.reduce((sum, t) => sum + f(t), 0);
      setPooled((p) => Math.max(8, p + eth((t) => t.eth * (t.buy ? 0.9 : -0.4))));
      setBalance((b) => Math.min(9, b + eth((t) => t.eth * (t.buy ? 0.012 : 0.035))));
      setRealized((r) => r + eth((t) => t.eth * (t.buy ? 0.004 : 0.011)));
    }, 1200);

    return () => {
      clearInterval(ages);
      clearInterval(blocks);
      clearInterval(latency);
      clearInterval(tape);
      window.removeEventListener("trenches:trade", onTrade);
    };
  }, []);

  const age = (at: number) => {
    const s = Math.max(0, Math.round((Date.now() - at) / 1000));
    return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m`;
  };

  return (
    <div className="flex h-full min-h-[380px] flex-col gap-3 p-4 text-[12px] leading-relaxed xl:min-h-[520px] xl:p-6 xl:text-[13px]">
      <div className="flex items-start justify-between gap-3">
        <span className="flex items-center gap-2.5">
          <img
            src={robinhood}
            alt=""
            className="h-[18px] w-[18px] shrink-0 object-contain xl:h-6 xl:w-6"
          />
          <span className="font-display text-[22px] text-foreground xl:text-[30px]">ROBINHOOD</span>
        </span>
        {/* Latency over block height — the two numbers you actually watch. */}
        <span className="text-right leading-tight">
          <span className={`block ${ms < 200 ? "text-good" : "text-brand"}`}>{ms}ms</span>
          <span className="block text-muted-foreground">{block.toLocaleString("en-US")}</span>
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {[
          ["Balance", `${balance.toFixed(3)} ETH`],
          ["Realized", `${realized >= 0 ? "+" : ""}${realized.toFixed(4)} ETH`],
          ["Pooled", `${pooled.toFixed(2)} ETH`],
        ].map(([k, v]) => (
          <div key={k} className="rounded-sm border border-border px-3 py-2">
            <div className="mb-1 text-[10px] tracking-wider text-muted-foreground uppercase">{k}</div>
            <div key={v} className="stat-tick font-display text-[16px] text-foreground xl:text-[20px]">
              {v}
            </div>
          </div>
        ))}
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-sm border border-border">
        <div className="border-b border-border px-2.5 py-1.5 text-[10px] tracking-wider text-muted-foreground uppercase">
          Trades
        </div>
        <div ref={box} className="min-h-0 flex-1 overflow-hidden">
          <table className="w-full">
            <tbody className="text-muted-foreground">
              {trades.slice(0, rows).map((t) => (
                <tr
                  key={t.id}
                  className={`border-b border-border/50 last:border-0 ${t.fresh ? "tape-row" : ""} ${
                    t.mine ? "bg-brand/10 text-foreground" : ""
                  }`}
                >
                  <td className="w-7 py-[7px] pl-2 text-center align-middle text-[14px] leading-none">
                    {t.mine ? "⭐" : ""}
                  </td>
                  <td className="px-2.5 py-[7px]">{age(t.at)}</td>
                  <td className={t.buy ? "text-good" : "text-bad"}>{t.buy ? "BUY" : "SELL"}</td>
                  <td className="text-right">{t.eth.toFixed(6)}</td>
                  <td className="px-2.5 text-right">{usd(t.cap)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex items-center gap-2 text-muted-foreground">
        <span className="text-brand">[ ]</span> buy 0.05
        <span className="text-brand">{"{ }"}</span> slippage 5%
        <span className="text-brand">&lt; &gt;</span> priority auto
      </div>
    </div>
  );
}

function TerminalPreview({
  src,
  title = "trenches of robinhood",
  flush,
  fill,
  float,
  children,
}: {
  src?: string;
  /** Not rendered — kept as the accessible name for the screenshot. */
  title?: string;
  /** Sit in place instead of bleeding off the right edge (used by the tour). */
  flush?: boolean;
  /** Stretch to the height of the container (the full-screen tour). */
  fill?: boolean;
  /** Hero treatment: overhang the column and lift off the page. */
  float?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={`w-full ${fill ? "h-full" : ""} ${
        // Overhanging the column is what makes it read as floating ABOVE the
        // page rather than sitting in a slot on it. The section clips it.
        float ? "" : ""
      }`}
    >
      <div
        className={`overflow-hidden rounded-md border border-border bg-card ${
          float
            ? "shadow-[0_40px_90px_-25px_rgba(0,0,0,0.65)] ring-1 ring-foreground/5"
            : "shadow-2xl"
        } ${fill ? "flex h-full flex-col" : ""}`}
      >
        {/* Traffic lights only — the window frame, without the browser bar's
            title strip. */}
        <div className="flex items-center gap-1.5 border-b border-border bg-foreground/[0.03] px-4 py-3">
          <span className="h-3 w-3 rounded-full bg-[#ff5f57]" />
          <span className="h-3 w-3 rounded-full bg-[#febc2e]" />
          <span className="h-3 w-3 rounded-full bg-[#28c840]" />
        </div>

        {src ? (
          <img
            src={src}
            alt={`Trenches — ${title}`}
            className={fill ? "block h-full w-full object-cover object-top" : "block w-full"}
          />
        ) : children ? (
          <div
            className={
              fill
                ? "flex-1 overflow-hidden"
                : "min-h-[300px] overflow-x-auto overflow-y-hidden"
            }
          >
            {children}
          </div>
        ) : (
          <LiveDashboard />
        )}
      </div>
    </div>
  );
}

function MockVenues({
  groups,
}: {
  groups: { chain: string; src?: string; soon?: boolean; items: string[] }[];
}) {
  return (
    <div className="flex h-full flex-col gap-4 p-5">
      {groups.map((g) => (
        <div key={g.chain} className={`rounded-sm border border-border ${g.soon ? "opacity-45" : ""}`}>
          <div className="flex items-center gap-2.5 border-b border-border px-4 py-2.5">
            {g.src && <img src={g.src} alt="" className="h-4 w-4 object-contain" />}
            <span className="text-[13px] text-foreground">{g.chain}</span>
            {g.soon && (
              <span className="rounded-sm border border-border px-1.5 py-px text-[10px] tracking-wider text-muted-foreground uppercase">
                soon
              </span>
            )}
          </div>
          {g.items.map((it) => (
            <div
              key={it}
              className="border-b border-border/50 px-4 py-2.5 text-[13px] text-muted-foreground transition-colors last:border-0 hover:bg-foreground/[0.06] hover:text-foreground"
            >
              {it}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * A binding as physical keys: `[ ]` is two caps, not one wide one, because they
 * are two keys. A separator like `/` stays plain text between them.
 */
function Keys({ combo }: { combo: string }) {
  return (
    <span className="flex items-center gap-1">
      {combo.split(/\s+/).map((tok, i) =>
        tok === "/" ? (
          <span key={i} className="text-muted-foreground">
            /
          </span>
        ) : (
          <kbd key={i} className="keycap text-[11px]">
            {tok}
          </kbd>
        ),
      )}
    </span>
  );
}

/**
 * The `?` overlay — the same thing the app shows, on the same key.
 *
 * Someone reading about a keyboard-driven tool will try the key. Having it do
 * nothing on the site would be the one wrong answer.
 */
function ShortcutsOverlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    // The page behind should not scroll under the sheet.
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[80vh] w-full max-w-3xl flex-col overflow-hidden rounded-md border border-border bg-card shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-2.5 text-[11px] tracking-wider text-muted-foreground uppercase">
          <span>Shortcuts</span>
          <span>
            <kbd className="keycap">esc</kbd> to close
          </span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {KEYS.map(([k, d]) => (
            <div
              key={k}
              className="flex gap-4 border-b border-border/50 px-2 py-[5px] text-[12px] transition-colors last:border-0 hover:bg-foreground/[0.06]"
            >
              <span className="w-[92px] shrink-0">
              <Keys combo={k!} />
            </span>
              <span className="text-muted-foreground">{d}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Every binding the app has, from its own docs. Shared by the Shortcuts panel
 *  and the `?` overlay, so the two can never disagree. */
const KEYS: string[][] = [
          ["b", "buy the configured size"],
          ["s", "sell a slice of the memecoin balance"],
          ["x", "sell the whole balance · Solana   ·   remove all liquidity positions · EVM"],
          ["S", "sell all the memecoins you hold · EVM"],
          ["[ ]", "buy size − / +"],
          ["( )", "sell size − / +"],
          ["{ }", "slippage looser / tighter"],
          ["< >", "price impact cap · EVM   priority fee · Solana"],
          ["0", "price impact cap off · EVM"],
          ["f", "live trenches — launches as they happen"],
          ["F", "verified pools — the curated list · EVM"],
          ["t", "top tokens — leaderboard · EVM"],
          ["p", "pools · EVM   add token by CA · Solana"],
          ["h", "wallet holdings · EVM"],
          ["a", "add liquidity · EVM, V4"],
          ["r", "remove one position · EVM"],
          ["d", "pick a second pool / arb mode · EVM"],
          ["e", "execute the arb · EVM"],
          ["M", "toggle mode — manual or copy"],
          ["m", "pick a mode from a list · EVM"],
          ["g", "profit filter on / off · EVM"],
          ["n", "duplicate-buy guard on / off · EVM"],
          ["P", "auto priority on / off · Solana"],
          ["l", "cycle trades · orders · logs"],
          ["c", "visualize the buyers on a chart · EVM"],
          ["R", "force a price refresh · EVM"],
          ["T", "theme picker"],
          ["D", "docs, in the app"],
          ["?", "shortcuts overlay"],
          ["W", "change wallet, same chain"],
          ["C", "change chain, without restarting"],
          ["q", "quit, after a yes/no prompt"],
          ["Q", "quit immediately, no prompt"],
          ["esc", "back one screen"],
        ];

function MockKeys({ keys }: { keys: string[][] }) {
  return (
    <div className="flex h-full min-h-0 flex-col p-5">
      {/* One column, scrolled inside the frame: the full set is long, and
          splitting it into columns made it read as a table of contents. */}
      <div className="min-h-0 flex-1 overflow-y-auto rounded-sm border border-border">
        {keys.map(([k, d]) => (
          <div
            key={k}
            className="flex gap-3 border-b border-border/50 px-4 py-[5px] text-[12px] transition-colors last:border-0 hover:bg-foreground/[0.06] hover:text-foreground"
          >
            <span className="w-[92px] shrink-0">
              <Keys combo={k!} />
            </span>
            <span className="text-muted-foreground">{d}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function MockInstall({ lines, note }: { lines: { cmd: string; tbd?: boolean }[]; note: string }) {
  return (
    <div className="flex h-full flex-col gap-2.5 p-5">
      {lines.map((l) => (
        <Cmd key={l.cmd} tbd={l.tbd}>
          {l.cmd}
        </Cmd>
      ))}
      <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">{note}</p>
    </div>
  );
}

/**
 * The scroll-driven feature tour.
 *
 * Each entry gets its own screenshot once they exist — drop the import into
 * `src` and the mock disappears for that step, no other change needed.
 */
const FEATURES: {
  name: string;
  /** Kept from the old standalone sections so the nav anchors still land. */
  id?: string;
  blurb: string;
  chrome: string;
  src?: string;
  /** A node, or "launches" for the interactive list that needs to know when it
   *  is the visible step. */
  mock: React.ReactNode | "launches" | "wallets";
}[] = [
  {
    name: "Shortcuts",
    id: "keys",
    blurb: "Press [?] for help with keyboard shortcuts and settings.",
    chrome: "trenches — shortcuts",
    mock: (
      <MockKeys keys={KEYS} />
    ),
  },
  {
    name: "Wallets",
    id: "wallets",
    blurb:
      "Press [W] to switch wallets, with keys kept in a password-encrypted keystore on your own device.",
    chrome: "trenches — wallets",
    mock: "wallets",
  },
  {
    name: "Pools",
    id: "pool",
    blurb:
      "Press [p] to switch pools or add one by CA, with price, liquidity and your position on one screen.",
    chrome: "trenches — pool",
    mock: <PoolPanels />,
  },
  {
    name: "Chains",
    id: "venues",
    blurb: "Press [C] to change chain — Robinhood Chain and Solana, five venues, and the same keys on each.",
    chrome: "trenches — venues",
    mock: (
      <MockVenues
        groups={[
          {
            chain: "Robinhood Chain",
            src: robinhood,
            items: [
              "Uniswap V3 — trade",
              "Uniswap V4 — trade, add or remove liquidity",
              "pons.family — new launches, and the ones that made it to Uniswap",
            ],
          },
          {
            chain: "Solana",
            src: solana,
            items: ["pump.fun — bonding curves and live launches", "PumpSwap AMM — coins that filled their curve"],
          },
          {
            chain: "Base",
            soon: true,
            items: ["Clanker", "Bankr"],
          },
          {
            chain: "BNB Chain",
            soon: true,
            items: ["Four Meme"],
          },
          {
            chain: "Hyperliquid",
            soon: true,
            items: ["Order book, not an AMM"],
          },
        ]}
      />
    ),
  },
  {
    name: "Trades",
    id: "tape",
    blurb:
      "Press [b] to buy or [x] to dump it all, signed locally and out on the wire.",
    chrome: "trenches — trades",
    mock: (
      <MockRows
        head={["age", "action", "amount SOL", "trader"]}
        rows={[
          ["2s", "BUY", "0.977778", "4YCD7moM…"],
          ["4s", "SELL", "0.655476", "2sK7gtAG…"],
          ["7s", "BUY", "0.244444", "GesfTA3X…"],
          ["9s", "SELL", "1.005363", "9M4giFFM…"],
          ["12s", "BUY", "0.488889", "5cjcW9wE…"],
        ]}
        sideCol={1}
      />
    ),
  },
  {
    name: "Trenches",
    id: "trenches",
    blurb:
      "Press [f] to catch pools as they are deployed, straight off the chain rather than an aggregator.",
    chrome: "trenches — live launches",
    mock: "launches",
  },
  {
    name: "Install",
    id: "install",
    blurb: "Clone it, build it, run it — a Rust toolchain is all you need.",
    chrome: "trenches — install",
    mock: (
      <MockInstall
        lines={[
          { cmd: "git clone <repo> && cd trenches-bot", tbd: true },
          { cmd: "cargo build --release --features solana" },
          { cmd: "./target/release/trenches" },
        ]}
        note="Configuration lives in ~/.config/trenches/, cache and logs in ~/.trenches/. Press D in the app for the full docs, including wallet setup."
      />
    ),
  },
];

/**
 * The launches screen, as the app draws it.
 *
 * Same columns and the same title line as `trenches_view` in the TUI, and the
 * same interaction: j/k or the arrows move the cursor, and the selected row is
 * marked rather than merely tinted. Hovering picks a row too, because a mouse
 * is what a visitor has.
 */
function LaunchList({ live }: { live: boolean }) {
  const rows = [
    ["AORP", "3.41", "$41.2K", "12%", "4s", "ok"],
    ["GIGA", "18.02", "$218K", "63%", "19s", "ok"],
    ["MOTO", "27.88", "$337K", "91%", "47s", "ok"],
    ["PEPE2", "1.94", "$23.4K", "8%", "2m", "warn"],
    ["WIF3", "12.55", "$151K", "44%", "3m", "ok"],
    ["BONKR", "31.20", "$377K", "97%", "4m", "ok"],
    ["SNIPE", "0.82", "$9.9K", "3%", "5m", "warn"],
    ["TOAD", "9.14", "$110K", "31%", "6m", "ok"],
  ];
  const [sel, setSel] = useState(1);

  // Only while this step is the one on screen: a page-wide key handler that
  // steals j/k from every other section would be worse than no handler at all.
  useEffect(() => {
    if (!live) return;
    const onKey = (e: KeyboardEvent) => {
      const down = e.key === "j" || e.key === "ArrowDown";
      const up = e.key === "k" || e.key === "ArrowUp";
      if (!down && !up) return;
      e.preventDefault();
      setSel((i) => Math.min(rows.length - 1, Math.max(0, i + (down ? 1 : -1))));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [live, rows.length]);

  const head = ["sym", "pooled SOL", "mkt cap", "bonded", "age", "risk"];

  return (
    <div className="flex h-full flex-col p-4 text-[12px] xl:p-5 xl:text-[13px]">
      {/* The panel title, worded as the app words it. */}
      <div className="mb-2 text-[11px] text-muted-foreground">
        Trenches — {rows.length} live coins <span className="text-brand">j/k</span> select ·{" "}
        <span className="text-brand">Enter</span> trade · <span className="text-brand">Esc</span> back
      </div>

      <div className="overflow-hidden rounded-sm border border-border">
        <table className="w-full">
          <thead>
            <tr className="border-b border-border text-[11px] text-muted-foreground">
              <th className="w-6" />
              {head.map((h) => (
                <th key={h} className="px-2 py-1.5 text-left font-normal">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([sym, pooled, cap, bonded, age, risk], i) => (
              <tr
                key={sym}
                onMouseEnter={() => setSel(i)}
                className={`border-b border-border/50 last:border-0 ${
                  i === sel ? "bg-foreground/[0.06] text-foreground" : "text-muted-foreground"
                }`}
              >
                {/* The cursor column, exactly as the table widget draws it. */}
                <td className="w-6 pl-2 text-brand">{i === sel ? "▸" : ""}</td>
                <td className="px-2 py-1">{sym}</td>
                <td className="px-2">{pooled}</td>
                <td className="px-2">{cap}</td>
                <td className={`px-2 ${Number.parseInt(bonded!) > 80 ? "text-good" : ""}`}>{bonded}</td>
                <td className="px-2">{age}</td>
                <td className={`px-2 ${risk === "warn" ? "text-bad" : "text-good"}`}>{risk}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * The wallet picker, as the app draws it: the actions first, then the keystores
 * on disk with the last-used one at the top. Same cursor and same keys as the
 * launches list.
 */
function WalletList({ live }: { live: boolean }) {
  const rows: { label: string; note?: string; action?: boolean }[] = [
    { label: "＋ Create new wallet", action: true },
    { label: "＋ Import private key", action: true },
    { label: "＋ Import seed phrase", action: true },
    { label: "~/.foundry/keystores/main", note: "last used" },
    { label: "~/.foundry/keystores/degen" },
    { label: "~/.foundry/keystores/cold" },
  ];
  const [sel, setSel] = useState(3);

  useEffect(() => {
    if (!live) return;
    const onKey = (e: KeyboardEvent) => {
      const down = e.key === "j" || e.key === "ArrowDown";
      const up = e.key === "k" || e.key === "ArrowUp";
      if (!down && !up) return;
      e.preventDefault();
      setSel((i) => Math.min(rows.length - 1, Math.max(0, i + (down ? 1 : -1))));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [live, rows.length]);

  return (
    <div className="flex h-full flex-col p-4 text-[12px] xl:p-5 xl:text-[13px]">
      <div className="mb-2 text-[11px] text-muted-foreground">
        Select Wallet or create one <span className="text-brand">j/k</span> select ·{" "}
        <span className="text-brand">Enter</span> use · <span className="text-brand">Esc</span> back
      </div>

      <div className="overflow-hidden rounded-sm border border-border">
        {rows.map((r, i) => (
          <div
            key={r.label}
            onMouseEnter={() => setSel(i)}
            className={`flex items-center gap-2 border-b border-border/50 px-2 py-[7px] last:border-0 ${
              i === sel ? "bg-foreground/[0.06] text-foreground" : "text-muted-foreground"
            }`}
          >
            <span className={`pl-1 ${r.action ? "text-foreground" : ""}`}>{r.label}</span>
            {r.note && <span className="text-brand">· {r.note}</span>}
          </div>
        ))}
      </div>

      {/* The app shows the derivation path for the highlighted choice. */}
      <div className="mt-2 text-[11px] text-muted-foreground">
        {rows[sel]?.action ? "m/44'/60'/0'/0/0 · EVM   m/44'/501'/0'/0' · Solana" : "password required to unlock"}
      </div>
    </div>
  );
}

/**
 * The dashboard's two side-by-side panels, with the app's own titles, field
 * names and order: `Wallet [W]` on the left, `Pool [p]` on the right.
 */
function PoolPanels() {
  const wallet: [string, string, string?][] = [
    ["Account", "0x8f3a…21bC"],
    ["ETH", "0.482000"],
    ["Token", "1,554.8320"],
    ["Basis", "0.000390 ETH/tok"],
    ["Inventory", "1554.83 (bought)"],
    ["Realized", "+0.0184 ETH", "good"],
    ["Last Fill", "BUY 0.000390 @ 313.82", "good"],
    ["Edge", "+4.2%", "good"],
  ];
  const pool: [string, string, string?][] = [
    ["Venue", "Uniswap V4"],
    ["Token", "AAPL"],
    ["Pair", "AAPL / USDG"],
    ["Risk", "ok", "good"],
    ["LP Locked", "yes", "good"],
    ["Price", "336.87 USDG"],
    ["Mkt Cap", "$1.07M"],
    ["Pooled", "42.85 USDG"],
    ["Supply", "3,185"],
  ];

  const Panel = ({ title, rows }: { title: string; rows: [string, string, string?][] }) => (
    <div className="flex-1 rounded-sm border border-border">
      {/* The app puts the key that opens a panel in its title. */}
      <div className="border-b border-border px-3 py-1.5 text-[11px] text-muted-foreground">{title}</div>
      <div className="p-3">
        {rows.map(([k, v, tone]) => (
          <div key={k} className="flex gap-3 py-[3px]">
            <span className="w-[86px] shrink-0 text-brand">{k}</span>
            <span className={tone === "good" ? "text-good" : "text-foreground"}>{v}</span>
          </div>
        ))}
      </div>
    </div>
  );

  const knob = (key: string, label: string, value: string) => (
    <div key={label} className="flex gap-2 py-[3px]">
      <span className="w-10 shrink-0 text-brand">{key}</span>
      <span className="w-[68px] shrink-0 text-brand">{label}</span>
      <span className="text-foreground">{value}</span>
    </div>
  );

  return (
    <div className="flex h-full flex-col gap-3 p-4 text-[12px] xl:p-5 xl:text-[13px]">
      <div className="flex items-stretch gap-3">
        <Panel title="Wallet [W]" rows={wallet} />
        <Panel title="Pool [p]" rows={pool} />
      </div>

      {/* Settings, as the app groups them: knobs left, modes right, status last. */}
      <div className="rounded-sm border border-border">
        <div className="border-b border-border px-3 py-1.5 text-[11px] text-muted-foreground">
          Settings
        </div>
        <div className="flex flex-wrap gap-x-10 p-3">
          <div>
            {knob("[ ]", "buy", "0.05 ETH")}
            {knob("( )", "sell", "100%")}
            {knob("{ }", "slippage", "5%")}
            {knob("< >", "impact", "3%")}
          </div>
          <div>
            {knob("[M]", "mode", "manual")}
            {knob("[g]", "guard", "OFF")}
          </div>
        </div>
        <div className="border-t border-border px-3 py-1.5">
          <span className="mr-3 text-brand">Status</span>
          <span className="text-muted-foreground">Watching AAPL / USDG on Uniswap V4</span>
        </div>
      </div>
    </div>
  );
}

function MockRows({
  head,
  rows,
  sideCol,
  accent,
}: {
  head: string[];
  rows: string[][];
  sideCol?: number;
  accent?: number;
}) {
  return (
    <table className="w-full text-[13px]">
      <thead>
        <tr className="border-b border-border text-muted-foreground">
          {head.map((h) => (
            <th key={h} className="px-4 py-2.5 text-left font-normal">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="align-top text-muted-foreground">
        {rows.map((r, i) => (
          <tr key={i} className="border-b border-border/50 last:border-0">
            {r.map((c, j) => (
              <td
                key={j}
                className={`px-4 py-2.5 ${
                  j === sideCol ? (c === "BUY" ? "text-good" : "text-bad") : ""
                } ${j === accent ? "text-brand" : ""}`}
              >
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function MockStats({ stats, lines }: { stats: string[][]; lines: string[][] }) {
  return (
    <div className="flex h-full flex-col gap-4 p-5">
      {/* Three across only when there is room: at phone widths the figures
          collided with their own borders and clipped mid-number. */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {stats.map(([k, v]) => (
          <div key={k} className="rounded-sm border border-border p-4">
            <div className="mb-2 text-[11px] tracking-wider text-muted-foreground uppercase">{k}</div>
            <div className="font-display text-[20px] break-words text-foreground sm:text-[26px]">
              {v}
            </div>
          </div>
        ))}
      </div>
      <div className="rounded-sm border border-border">
        {lines.map(([k, v]) => (
          <div
            key={k}
            className="flex flex-wrap justify-between gap-x-4 border-b border-border/50 px-4 py-2.5 text-[12px] last:border-0 sm:text-[13px]"
          >
            <span className="text-brand">{k}</span>
            <span className="text-muted-foreground">{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function MockList({ title, items, active }: { title: string; items: string[]; active: number }) {
  return (
    <div className="h-full p-5 text-[13px]">
      <div className="mb-3 text-[11px] tracking-wider text-muted-foreground uppercase">{title}</div>
      <div className="rounded-sm border border-border">
        {items.map((it, i) => (
          <div
            key={it}
            className={`border-b border-border/50 px-4 py-2.5 last:border-0 ${
              i === active ? "bg-foreground/5 text-brand" : "text-muted-foreground"
            }`}
          >
            {it}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Sticky preview, scrolling index. The screenshot swaps as each step passes
 * the middle of the viewport; the nav is also clickable, because a reader who
 * wants step four should not have to scroll for it.
 */
/**
 * The tour's state. It lives here rather than inside the section because the
 * INDEX now sits in the sidebar and the panel sits in the content column — two
 * components that have to agree on which step is showing.
 */
function useTour() {
  // -1 is the hero. The rail should say Welcome while you are on it, rather
  // than highlighting a feature you have not scrolled to yet.
  const [active, setActive] = useState(-1);
  const steps = useRef<(HTMLDivElement | null)[]>([]);
  const hero = useRef<HTMLElement | null>(null);

  useEffect(() => {
    // Fire when a step crosses the middle band of the viewport, so the change
    // lands as the step reads rather than when it first peeks in at the edge.
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          if (e.target === hero.current) {
            setActive(-1);
            continue;
          }
          const i = steps.current.indexOf(e.target as HTMLDivElement);
          if (i >= 0) setActive(i);
        }
      },
      { rootMargin: "-45% 0px -45% 0px", threshold: 0 },
    );
    if (hero.current) io.observe(hero.current);
    for (const el of steps.current) if (el) io.observe(el);
    return () => io.disconnect();
  }, []);

  const goTo = (i: number) =>
    i < 0
      ? scrollTo({ top: 0, behavior: "smooth" })
      : steps.current[i]?.scrollIntoView({ behavior: "smooth", block: "center" });

  return { active, steps, hero, goTo };
}

type Tour = ReturnType<typeof useTour>;

/** The scrolling steps and the sticky panel. The index is in the sidebar. */
function FeatureTour({ tour }: { tour: Tour }) {
  const { active, steps } = tour;
  // Below zero means the hero is on screen; the panel shows the first step,
  // ready for when the reader arrives.
  const feature = FEATURES[Math.max(0, active)]!;

  return (
    <section id="features">
      {/* Panel and scroll steps share one grid cell: the steps give the column
          its height, the panel pins inside it. */}
      <div className="grid px-8 py-10 lg:py-0">
        <div className="col-start-1 row-start-1">
          {FEATURES.map((f, i) => (
            <div
              key={f.name}
              id={f.id}
              ref={(el) => {
                steps.current[i] = el;
              }}
              className="snap-section flex min-h-[80vh] flex-col justify-center lg:min-h-[calc(100vh-3.5rem)]"
            >
              {/* On small screens the sticky panel is off, so each step carries
                  its own copy and image inline. */}
              <Reveal className="lg:hidden">
                <div className="mb-2 text-[11px] tracking-[0.5px] text-brand uppercase">
                  {f.name}
                </div>
                <p className="mb-5 text-[15px] text-muted-foreground">{f.blurb}</p>
                <TerminalPreview title={f.chrome} src={f.src} flush>
                  {f.mock === "launches" ? (
                    <LaunchList live={false} />
                  ) : f.mock === "wallets" ? (
                    <WalletList live={false} />
                  ) : (
                    f.mock
                  )}
                </TerminalPreview>
              </Reveal>
            </div>
          ))}
        </div>

        <div className="col-start-1 row-start-1 hidden lg:block">
          {/* Pins for the whole scroll and fills the screen: at a third of the
              viewport the panel read as a thumbnail, not a dashboard. */}
          <div className="sticky top-0 flex h-svh flex-col justify-center py-8">
            <div key={active} className="step-in h-full">
              <TerminalPreview title={feature.chrome} src={feature.src} flush fill>
                {feature.mock === "launches" ? (
                  <LaunchList live />
                ) : feature.mock === "wallets" ? (
                  <WalletList live />
                ) : (
                  feature.mock
                )}
              </TerminalPreview>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Full-bleed band: a fixed label, then the protocols scrolling past it. */
function ProtocolMarquee() {
  return (
    <div className="shell flex items-stretch border-y border-border">
      <span className="z-[1] flex shrink-0 items-center whitespace-nowrap border-r border-border bg-background py-2 pr-[22px] pl-8 text-[11px] tracking-[0.1em] text-muted-foreground uppercase">
        Supported protocols
      </span>
      <div className="marquee flex-1">
        <div className="marquee-track" aria-label="Protocols you can trade on Trenches">
          {PROTOCOLS.map((p) => (
            <MarqueeItem key={p.name} {...p} />
          ))}
          {PROTOCOLS.map((p) => (
            <MarqueeItem key={`${p.name}-clone`} {...p} clone />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * The two vertical rules marking where content starts and stops.
 *
 * Fixed rather than per-section, so they run unbroken down the page — a rule
 * that restarts at every section reads as a border, not a measure. Sits above
 * section backgrounds (which are opaque) but below the sticky header, and never
 * takes a click.
 */
function Gutters() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[5] hidden lg:block">
      <div className="mx-auto flex h-full w-full max-w-[1388px]">
        <div className="w-[236px] shrink-0" />
        <div className="h-full flex-1 border-r border-border" />
      </div>
    </div>
  );
}

/** Desktop: a persistent rail. Everything global lives here, not in a bar. */
function SidebarNav({ tour }: { tour: Tour }) {
  const { active, goTo } = tour;
  // The highlight is one element that slides, rather than a border switching on
  // and off per item — that is what makes the movement continuous.
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const [marker, setMarker] = useState({ top: 0, height: 0 });

  useEffect(() => {
    // Welcome sits at index 0 of the list, so a feature at `active` is one row
    // further down.
    const el = items.current[active + 1];
    if (el) setMarker({ top: el.offsetTop, height: el.offsetHeight });
  }, [active]);

  return (
    <nav
      aria-label="Primary"
      className="sticky top-0 hidden h-svh w-[236px] shrink-0 flex-col justify-between self-start border-r border-border py-6 lg:flex"
    >
      <div className="flex min-h-0 flex-col gap-7">
        <a href="/" className="px-6 font-display text-[1.05rem] no-underline">
          <span className="text-brand">▚ </span>Trenches.sh
        </a>

        <div>
          <div className="mb-3 px-6 text-[11px] tracking-[0.5px] text-brand uppercase">
            Features
          </div>
          <div className="relative">
            <span
              aria-hidden="true"
              className="absolute left-0 w-full border-l-2 border-brand bg-foreground/5 transition-[transform,height] duration-500 ease-out"
              style={{ height: marker.height, transform: `translateY(${marker.top}px)` }}
            />
            {[{ name: "Welcome" }, ...FEATURES].map((f, idx) => {
              const i = idx - 1;
              return (
              <button
                key={f.name}
                type="button"
                ref={(el) => {
                  items.current[idx] = el;
                }}
                onClick={() => goTo(i)}
                className={`relative flex w-full items-center border-l-2 border-transparent py-2 pr-6 pl-[22px] text-left text-sm transition-colors duration-300 ${
                  i === active ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {f.name}
              </button>
              );
            })}
          </div>

          {/* Under the list, so the index reads as one block and the copy
              explains what you have landed on. */}
          <p className="mt-5 px-6 text-[13px] leading-relaxed text-muted-foreground">
            {active < 0
              ? "A terminal for trading memecoins on Robinhood Chain and Solana."
              : FEATURES[active]!.blurb}
          </p>
        </div>
      </div>

      <a
        href="#install"
        className="mx-6 inline-flex h-9 items-center justify-center self-start rounded-sm border border-border px-4 text-sm transition-colors hover:border-brand hover:text-brand"
      >
        Install
      </a>
    </nav>
  );
}

/** Below lg the rail becomes a fixed bar with a sheet under it. */
function MobileHeader({
  menu,
  setMenu,
  goTo,
}: {
  menu: boolean;
  setMenu: (v: boolean) => void;
  goTo: (i: number) => void;
}) {
  return (
    <div className="lg:hidden">
      <header className="fixed inset-x-0 top-0 z-50 border-b border-border bg-background/90 backdrop-blur">
        <div className="flex h-14 items-center justify-between px-6">
          <a href="/" className="font-display text-[1.05rem] no-underline">
            <span className="text-brand">▚ </span>Trenches.sh
          </a>
          <button
            type="button"
            onClick={() => setMenu(!menu)}
            aria-expanded={menu}
            aria-controls="mobile-nav"
            aria-label={menu ? "Close menu" : "Open menu"}
            className="-mr-2 p-2"
          >
            {menu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
        {menu && (
          <nav id="mobile-nav" className="max-h-[70svh] overflow-y-auto border-t border-border bg-background">
            {FEATURES.map((f, i) => (
              <button
                key={f.name}
                type="button"
                // Tapping closes the sheet — leaving it open over the section
                // you just jumped to would hide what you asked for.
                onClick={() => {
                  setMenu(false);
                  goTo(i);
                }}
                className="block w-full border-b border-border/50 px-6 py-3.5 text-left text-sm last:border-0 hover:text-brand"
              >
                {f.name}
              </button>
            ))}
          </nav>
        )}
      </header>
    </div>
  );
}

/** Three-way theme control: follow the OS, or override it either way. */
function ThemeToggle() {
  const [mode, setMode] = useState<"system" | "light" | "dark">("system");

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem("theme");
    } catch {}
    if (saved === "light" || saved === "dark") setMode(saved);
  }, []);

  useEffect(() => {
    const dark =
      mode === "dark" ||
      (mode === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
    try {
      if (mode === "system") localStorage.removeItem("theme");
      else localStorage.setItem("theme", mode);
    } catch {}
  }, [mode]);

  const opts = [
    { key: "system", icon: Monitor, label: "System theme" },
    { key: "light", icon: Sun, label: "Light theme" },
    { key: "dark", icon: Moon, label: "Dark theme" },
  ] as const;

  return (
    <fieldset className="flex items-center gap-1">
      <legend className="sr-only">Theme</legend>
      {opts.map(({ key, icon: Icon, label }) => (
        <button
          key={key}
          type="button"
          aria-label={label}
          aria-pressed={mode === key}
          onClick={() => setMode(key)}
          className={`flex size-7 items-center justify-center rounded-sm transition-colors ${
            mode === key ? "bg-foreground/10 text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Icon className="size-4" />
        </button>
      ))}
    </fieldset>
  );
}

const FOOTER_COLS: { title: string; links: { label: string; href: string; ext?: boolean }[] }[] = [
  {
    title: "Trenches",
    links: [
      { label: "Chains", href: "#venues" },
      { label: "Shortcuts", href: "#keys" },
      { label: "Install", href: "#install" },
    ],
  },
  {
    title: "Docs",
    links: [
      { label: "Wallets", href: "#wallets" },
      { label: "Pools", href: "#pool" },
      { label: "Trades", href: "#tape" },
    ],
  },
  {
    title: "Socials",
    links: [{ label: "X (@msakiart)", href: "https://x.com/msakiart", ext: true }],
  },
  {
    title: "Legal",
    links: [
      { label: "Terms", href: "/terms" },
      { label: "Privacy", href: "/privacy" },
      { label: "Licence", href: "/license" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="snap-section border-t border-border px-6 pt-16 pb-8 lg:px-10">
      <div className="flex flex-col gap-16">
        <div className="flex flex-col gap-12 lg:flex-row lg:gap-8">
          <div className="flex w-full flex-col gap-4 lg:w-[180px] lg:shrink-0">
            <p className="m-0 text-[13px] text-muted-foreground">© 2026 Trenches.sh</p>
            <ThemeToggle />
          </div>

          <nav
            aria-label="Footer"
            className="grid w-full grid-cols-2 gap-x-8 gap-y-10 lg:flex-1 lg:grid-cols-3"
          >
            {FOOTER_COLS.map((col) => (
              <div key={col.title} className="flex flex-col gap-3">
                <h2 className="text-[13px] font-medium text-foreground">{col.title}</h2>
                <ul className="flex flex-col gap-1.5">
                  {col.links.map((l) => (
                    <li key={l.label}>
                      <a
                        href={l.href}
                        {...(l.ext ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                        className="text-[13px] text-muted-foreground transition-colors hover:text-foreground"
                      >
                        {l.label}
                        {l.ext && <span className="sr-only"> (opens in a new tab)</span>}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        {/* The wordmark as a full-width rule, the way the reference closes out. */}
        <div
          aria-hidden="true"
          className="font-display text-[clamp(48px,13vw,150px)] leading-[0.8] text-foreground/10 select-none"
          style={{ wordSpacing: "-0.22em" }}
        >
          trenches.sh
        </div>

        <p className="m-0 max-w-[70ch] text-[12px] leading-relaxed text-muted-foreground">
          Trenches is beta software for trading memecoins. Trading is risky and you
          can lose everything you put in. Nothing here is financial advice.
        </p>
      </div>
    </footer>
  );
}

export function App() {
  const [menu, setMenu] = useState(false);
  const [help, setHelp] = useState(false);
  const tour = useTour();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return;
      if (e.key === "?") {
        e.preventDefault();
        setHelp((v) => !v);
        return;
      }
      // `x` dumps the position, the same key it is in the app. `b` and `s`
      // belong to their keycaps, which handle their own press state.
      if (e.key === "x" && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) {
        window.dispatchEvent(new CustomEvent("trenches:trade", { detail: "dump" }));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Snapping belongs to this page, not the document: the legal pages share the
  // footer, and a snap target down there hijacked their scroll.
  useEffect(() => {
    document.documentElement.classList.add("snap");
    return () => document.documentElement.classList.remove("snap");
  }, []);

  return (
    <div className="mx-auto flex min-h-svh w-full max-w-[1388px] flex-col lg:flex-row">
      <Gutters />
      <ShortcutsOverlay open={help} onClose={() => setHelp(false)} />
      <MobileHeader menu={menu} setMenu={setMenu} goTo={tour.goTo} />
      <SidebarNav tour={tour} />

      <main className="relative flex min-w-0 flex-1 flex-col pt-14 lg:pt-0">
        <section
          ref={tour.hero}
          className="scanlines snap-section relative flex min-h-[calc(100vh-3.5rem)] flex-col border-b border-border bg-background"
        >
          {/* Decorative only: hidden on small screens, where it would sit under
              the copy instead of beside the preview. */}
          <div
            aria-hidden="true"
            className="hero-glow absolute top-0 right-0 hidden h-[86%] overflow-hidden lg:left-[48%] lg:block"
          />

          <div className="shell shell-pad relative z-[6] grid flex-1 grid-cols-1 items-stretch lg:grid-cols-[0.95fr_1.05fr] lg:gap-10">
            <div className="relative z-10 flex flex-col justify-end py-16 lg:pt-10 lg:pb-14">
              <div className="lg:bg-[linear-gradient(to_right,var(--background)_0%,var(--background)_74%,transparent_100%)] lg:py-4">
              <Reveal>
                <h1 className="m-0 max-w-[640px] text-[clamp(34px,4.6vw,56px)] leading-[1.04]">
                  Trade the trenches <span className="text-brand">from your terminal.</span>
                </h1>
              </Reveal>
              <Reveal delay={160} className="mt-8 flex flex-wrap items-center gap-2.5">
                <a
                  href="#install"
                  className="inline-flex h-[41px] items-center justify-center rounded-sm bg-foreground px-8 text-[15px] font-semibold whitespace-nowrap text-background transition-colors hover:bg-brand hover:text-background"
                >
                  Install
                </a>
                <a
                  href="#keys"
                  className="inline-flex h-[41px] items-center justify-center rounded-sm border border-border px-8 text-[15px] font-semibold whitespace-nowrap transition-colors hover:border-brand hover:text-brand"
                >
                  See the shortcuts
                </a>
              </Reveal>
              <Reveal delay={240}>
                <p className="mt-9 max-w-[56ch] border-l-2 border-brand py-0.5 pl-4 text-[0.95rem] text-muted-foreground">
                  Start trading memecoins like a bot. Trade fast, trade
                  like a bot — press <TradeKey k="b" side="buy" /> to buy,{" "}
                  <TradeKey k="s" side="sell" /> to sell.
                </p>
                </Reveal>
              </div>
            </div>

            <Reveal
              delay={120}
              className="relative z-0 self-center pt-2 pb-12 lg:h-[58vh] lg:min-h-[400px] lg:w-[132%] lg:-translate-x-[14%] xl:h-[74vh] xl:min-h-[560px] xl:w-[168%] xl:-translate-x-[26%]"
            >
              <div className="hero-tilt h-full">
                <TerminalPreview float fill />
              </div>
            </Reveal>
          </div>

            <ProtocolMarquee />
        </section>

        <FeatureTour tour={tour} />

        <SiteFooter />
      </main>
    </div>
  );
}

export default App;
