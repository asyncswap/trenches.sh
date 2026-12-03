import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { formatUnits, parseEther, type Address } from "viem";
import pkg from "../../package.json";
import baseLogo from "../assets/chains/base.svg";
import { ShortcutsOverlay, ThemeMenu } from "../components/shell";
import { ago, newPools, poolByAddress, poolTrades, searchPools, trendingPools, usd, type Pool, type Trade as Fill } from "./market";
import { NATIVE, execute, getQuote } from "./swap";
import { connect, disconnect, publicClient, useBalances, useWallet } from "./wallet";

type PanelId = "t" | "c" | "o" | "l";
type LogLine = Status & { at: number };
type List = "trending" | "top" | "new";
type Status = { tone: "info" | "good" | "bad"; text: string; hash?: string };

const LISTS: List[] = ["trending", "top", "new"];
const SIZES = ["0.0005", "0.001", "0.002", "0.005", "0.01", "0.02", "0.05", "0.1", "0.2", "0.5", "1"];
const SELL_PCTS = [10, 25, 50, 100];

const COMMIT = (() => {
  try {
    return process.env.TRENCHES_COMMIT ?? "dev";
  } catch {
    return "dev";
  }
})();

let pushStatus: (s: Status) => void = () => {};

const stepSize = (v: string, dir: 1 | -1) => {
  const n = Number(v) || 0;
  const next = dir > 0 ? SIZES.find(x => Number(x) > n) : [...SIZES].reverse().find(x => Number(x) < n);
  return next ?? (dir > 0 ? SIZES[SIZES.length - 1]! : SIZES[0]!);
};

const stepPct = (v: number, dir: 1 | -1) => {
  const i = SELL_PCTS.indexOf(v);
  return SELL_PCTS[Math.max(0, Math.min(SELL_PCTS.length - 1, (i < 0 ? 2 : i) + dir))]!;
};

const usePoll = <T,>(load: () => Promise<T>, deps: unknown[], everyMs: number) => {
  const [value, setValue] = useState<T>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    let live = true;
    const run = () =>
      load()
        .then(v => live && (setValue(v), setError(undefined)))
        .catch(e => live && setError((e as Error).message));
    setValue(undefined);
    run();
    const id = setInterval(run, everyMs);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, deps);
  return { value, error };
};

const useStored = (key: string, initial: string) => {
  const [v, setV] = useState<string>(() => localStorage.getItem(key) ?? initial);
  useEffect(() => localStorage.setItem(key, v), [key, v]);
  return [v, setV] as const;
};

const useKeys = (handler: (e: KeyboardEvent) => boolean | void, deps: unknown[]) => {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA") {
        if (e.key === "Escape") t.blur();
        return;
      }
      if (document.querySelector('[role="dialog"]')) return;
      if (ref.current(e) !== false) e.preventDefault();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, deps);
};

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const num = (n: number, digits = 6) => n.toLocaleString(undefined, { maximumSignificantDigits: digits });
const pct = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(Math.abs(n) >= 100 ? 0 : 1)}%`;
const tone = (n: number) => (n >= 0 ? "text-good" : "text-bad");
const version = (dex: string) => dex.match(/v\d/)?.[0] ?? "";

const trade = async (pool: Pool, side: "buy" | "sell", amount: bigint, account: Address | undefined, onDone?: () => void) => {
  if (!account) return connect().catch(e => pushStatus({ tone: "bad", text: (e as Error).message }));
  if (amount <= 0n) return pushStatus({ tone: "bad", text: `Nothing to ${side}` });
  const label = `${side} ${pool.base.symbol}`;
  try {
    pushStatus({ tone: "info", text: `${label} · quoting` });
    const [tokenIn, tokenOut] = side === "buy" ? [NATIVE, pool.base.address] : [pool.base.address, NATIVE];
    const q = await getQuote(tokenIn, tokenOut, amount, account);
    const out = Number(formatUnits(BigInt(q.quote.output.amount), side === "buy" ? pool.base.decimals : 18));
    pushStatus({ tone: "info", text: `${label} · ${num(out)} ${side === "buy" ? pool.base.symbol : "ETH"}` });
    const hash = await execute(q, account, step => pushStatus({ tone: "info", text: `${label} · ${step}` }));
    pushStatus({ tone: "good", text: `${side === "buy" ? "bought" : "sold"} ${pool.base.symbol}`, hash });
    onDone?.();
  } catch (e) {
    const message = (e as { shortMessage?: string }).shortMessage ?? (e as Error).message;
    pushStatus({ tone: "bad", text: `${label} · ${message.slice(0, 160)}` });
  }
};

const Key = ({ k, onClick, children, color = "text-brand" }: { k: string; onClick?: () => void; children?: ReactNode; color?: string }) => (
  <button type="button" onClick={onClick} className="whitespace-nowrap text-left hover:text-foreground">
    <span className={color}>[{k}]</span>
    {children ? <span className="ml-1.5">{children}</span> : null}
  </button>
);

const Box = ({ title, right, className = "", children }: { title: ReactNode; right?: ReactNode; className?: string; children: ReactNode }) => (
  <section className={`relative min-w-0 border border-brand/70 px-3 pt-4 pb-2 ${className}`}>
    <div className="absolute -top-3 left-3 flex max-w-[calc(100%-1.5rem)] bg-background px-1.5 text-brand">{title}</div>
    {right ? <div className="absolute -top-3 right-3 flex gap-2 bg-background px-1.5">{right}</div> : null}
    {children}
  </section>
);

const Field = ({ label, children, className = "", fade = false }: { label: string; children: ReactNode; className?: string; fade?: boolean }) => (
  <div className="grid grid-cols-[7.5rem_1fr] gap-2">
    <span className="text-brand">{label}</span>
    <span className={`min-w-0 whitespace-nowrap ${fade ? "fade-x overflow-hidden" : ""} ${className}`}>{children}</span>
  </div>
);

const Header = ({ onHelp }: { onHelp: () => void }) => {
  const block = usePoll(async () => {
    const t = performance.now();
    const n = await publicClient.getBlockNumber();
    return { n, ms: Math.round(performance.now() - t) };
  }, [], 4_000);
  return (
    <Box
      title={
        <span className="fade-x flex min-w-0 items-center gap-4 overflow-x-auto whitespace-nowrap pr-4">
          <Key k="?" onClick={onHelp}>
            Trenches Bot
          </Key>
          <span className="text-foreground">Trade</span>
          <span title="soon" className="text-muted-foreground">
            [L] Leaderboard
          </span>
          <span title="soon" className="text-muted-foreground">
            [A] Agents
          </span>
        </span>
      }
    >
      <div className="flex items-center justify-between gap-4">
        <a href="/" className="flex items-center gap-3">
          <img src={baseLogo} alt="Base" className="size-[clamp(1.75rem,5vw,3.25rem)]" />
          <span className="display text-[clamp(2rem,6vw,4rem)] text-brand leading-none">BASE</span>
        </a>
        <div className="shrink-0 text-right leading-snug">
          <div className="text-brand">Base Mainnet</div>
          <div>
            <span className={block.value && block.value.ms < 300 ? "text-good" : "text-brand"}>{block.value ? `${block.value.ms}ms` : "…"}</span> latency
          </div>
          <div>
            <span className="tabular-nums">{block.value ? String(block.value.n) : "…"}</span> block
          </div>
        </div>
      </div>
    </Box>
  );
};

const WalletBox = ({ pool, mine, refresh }: { pool?: Pool; mine: Fill[]; refresh: number }) => {
  const wallet = useWallet();
  const balances = useBalances(wallet.account, pool?.base.address, refresh);
  const token = balances && pool ? Number(formatUnits(balances.token, pool.base.decimals)) : 0;
  const bought = mine.filter(t => t.kind === "buy").reduce((s, t) => s + t.usd, 0);
  const sold = mine.filter(t => t.kind === "sell").reduce((s, t) => s + t.usd, 0);
  const value = pool ? token * pool.priceUsd : 0;
  const pnl = sold + value - bought;
  return (
    <Box title={<Key k="W" onClick={() => (wallet.account ? disconnect() : connect().catch(e => pushStatus({ tone: "bad", text: (e as Error).message })))}>Wallet</Key>}>
      {wallet.account ? (
        <>
          <Field label="Account" className="text-sky-400" fade>
            {wallet.account}
          </Field>
          <Field label="ETH">{balances ? num(Number(formatUnits(balances.eth, 18))) : "…"}</Field>
          {pool ? (
            <>
              <Field label={pool.base.symbol}>{balances ? num(token) : "…"}</Field>
              <Field label="Value">{usd(value)}</Field>
              <Field label="Bought">{usd(bought)}</Field>
              <Field label="Sold">{usd(sold)}</Field>
              <Field label="PnL" className={tone(pnl)}>
                {mine.length ? `${pnl >= 0 ? "+" : ""}${usd(pnl)}` : "—"}
              </Field>
              <Field label="Activity">{mine.length} trades in the tape</Field>
            </>
          ) : null}
        </>
      ) : (
        <div className="px-2 py-1">
          <p>No account</p>
          <p className="mt-4 text-sky-400">
            <Key k="W" onClick={() => connect().catch(e => pushStatus({ tone: "bad", text: (e as Error).message }))} color="text-sky-400">
              connect a wallet
            </Key>
          </p>
        </div>
      )}
    </Box>
  );
};

const PoolBox = ({ pool }: { pool: Pool }) => (
  <Box title={<Key k="p">Pool</Key>}>
    <Field label="Protocol" className="text-brand" fade>
      Uniswap {version(pool.dex).toUpperCase()} {pool.base.symbol}/{pool.quote.symbol}
    </Field>
    <Field label="Token" fade>{pool.base.address}</Field>
    <Field label="Pool" fade>{pool.address}</Field>
    <Field label="Price">{usd(pool.priceUsd)}</Field>
    <Field label="Mkt Cap">{usd(pool.marketCap)}</Field>
    <Field label="Liquidity">{usd(pool.liquidity)}</Field>
    <Field label="Vol 24h">{usd(pool.volume24)}</Field>
    <Field label="Change">
      {(["m5", "h1", "h6", "h24"] as const).map(f => (
        <span key={f} className="mr-4">
          <span className="text-muted-foreground">{f.slice(1) + f[0]} </span>
          <span className={tone(pool.change[f])}>{pct(pool.change[f])}</span>
        </span>
      ))}
    </Field>
    <Field label="Txns 5m">
      <span className="text-good">{pool.txns.m5.buys} buys</span> <span className="text-bad">{pool.txns.m5.sells} sells</span>
    </Field>
    <Field label="Age">{ago(pool.createdAt)}</Field>
  </Box>
);

const EmptyPool = ({ act }: { act: (k: string) => void }) => (
  <Box title={<Key k="p">Pool</Key>}>
    <div className="px-2 py-1">
      <p>No pool selected</p>
      <div className="mt-4 flex flex-col items-start text-sky-400">
        <Key k="f" onClick={() => act("f")} color="text-sky-400">
          find pools in the trenches
        </Key>
        <Key k="k" onClick={() => act("k")} color="text-sky-400">
          top tokens
        </Key>
        <Key k="n" onClick={() => act("n")} color="text-sky-400">
          new pairs
        </Key>
      </div>
    </div>
  </Box>
);

const EmptyTrades = ({ act, right }: { act: (k: string) => void; right?: ReactNode }) => (
  <Box title="Trades (0) ⭐ = you" right={right} className="flex min-h-0 flex-1 flex-col">
    <div className="pt-4 text-center italic">
      <p className="text-sky-400">
        press <Key k="W" onClick={() => act("W")} color="text-sky-400" /> to connect a wallet, then <Key k="f" onClick={() => act("f")} color="text-sky-400" /> or{" "}
        <Key k="k" onClick={() => act("k")} color="text-sky-400" /> to pick a token
      </p>
      <p className="text-muted-foreground">nothing trades until you do both</p>
    </div>
  </Box>
);

const SettingsBox = ({ size, sellPct, act, status }: { size: string; sellPct: number; act: (k: string) => void; status?: Status }) => (
  <Box title="Settings">
    <div className="grid grid-cols-1 gap-x-10 sm:grid-cols-[auto_auto_1fr]">
      <div>
        <div className="grid grid-cols-[7.5rem_1fr] gap-2">
          <span className="text-brand">
            <button type="button" onClick={() => act("[")} className="hover:text-foreground">[</button>{" "}
            <button type="button" onClick={() => act("]")} className="hover:text-foreground">]</button> <span className="text-foreground">buy</span>
          </span>
          <span>{size} ETH</span>
        </div>
        <div className="grid grid-cols-[7.5rem_1fr] gap-2">
          <span className="text-brand">
            <button type="button" onClick={() => act("(")} className="hover:text-foreground">(</button>{" "}
            <button type="button" onClick={() => act(")")} className="hover:text-foreground">)</button> <span className="text-foreground">sell</span>
          </span>
          <span>{sellPct}%</span>
        </div>
      </div>
      <div>
        <Field label="slippage">auto</Field>
        <Field label="fee">0.5%</Field>
      </div>
      <div>
        <Field label="mode">manual</Field>
        <Field label="route">Uniswap Trading API</Field>
      </div>
    </div>
    <div className="mt-1 flex gap-3">
      <span className="text-brand">Status</span>
      <span className={`min-w-0 overflow-hidden whitespace-nowrap ${(status?.text.length ?? 0) > 90 ? "fade-x" : ""} ${status?.tone === "bad" ? "text-bad" : status?.tone === "good" ? "text-good" : ""}`}>
        {status ? status.text : "Ready."}
        {status?.hash ? (
          <a href={`https://basescan.org/tx/${status.hash}`} target="_blank" rel="noreferrer" className="ml-2 text-sky-400 underline">
            basescan
          </a>
        ) : null}
      </span>
    </div>
  </Box>
);

const PANELS: [PanelId, string][] = [
  ["t", "trades"],
  ["c", "chart"],
  ["o", "orders"],
  ["l", "logs"],
];

const PanelKeys = ({ panel, act }: { panel: PanelId; act: (k: string) => void }) => (
  <>
    {PANELS.map(([k, name]) => (
      <button key={k} type="button" title={name} onClick={() => act(k)} className={k === panel ? "text-sky-400" : "text-brand/60 hover:text-brand"}>
        [{k}]
      </button>
    ))}
  </>
);

const ChartBox = ({ pool, right }: { pool: Pool; right: ReactNode }) => (
  <Box title={`Chart ${pool.base.symbol}/${pool.quote.symbol}`} right={right} className="flex min-h-0 flex-1 flex-col">
    <iframe title="chart" src={`https://www.geckoterminal.com/base/pools/${pool.address}?embed=1&info=0&swaps=0`} className="min-h-0 w-full flex-1" />
  </Box>
);

const LogsBox = ({ logs, right }: { logs: LogLine[]; right: ReactNode }) => (
  <Box title={`Logs (${logs.length})`} right={right} className="flex min-h-0 flex-1 flex-col">
    <ol className="min-h-0 flex-1 overflow-auto tabular-nums">
      {logs.length === 0 ? <li className="pt-4 text-center text-muted-foreground italic">nothing logged yet</li> : null}
      {[...logs].reverse().map((l, i) => (
        <li key={l.at + ":" + i} className="flex gap-3">
          <span className="shrink-0 text-muted-foreground">{new Date(l.at).toLocaleTimeString()}</span>
          <span className={`fade-x min-w-0 overflow-hidden whitespace-nowrap ${l.tone === "bad" ? "text-bad" : l.tone === "good" ? "text-good" : ""}`}>
            {l.text}
            {l.hash ? (
              <a href={`https://basescan.org/tx/${l.hash}`} target="_blank" rel="noreferrer" className="ml-2 text-sky-400 underline">
                {short(l.hash)}
              </a>
            ) : null}
          </span>
        </li>
      ))}
    </ol>
  </Box>
);

const TradesBox = ({ pool, trades, me, title, right, empty }: { pool: Pool; trades: Fill[]; me?: string; title?: string; right?: ReactNode; empty?: string }) => {
  const cols = "grid grid-cols-[1.5rem_3.5rem_2.5rem_3.5rem_8rem_7rem_6rem_8rem_1fr] gap-3";
  return (
    <Box title={title ?? `Trades (${trades.length}) ⭐ = you`} right={right} className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-auto">
        {empty && trades.length === 0 ? <p className="pt-4 text-center text-muted-foreground italic">{empty}</p> : (
        <div className="min-w-[980px] tabular-nums">
          <div className={`${cols} sticky top-0 bg-background text-sky-400`}>
            <span />
            <span>age</span>
            <span>pool</span>
            <span>action</span>
            <span>amount</span>
            <span>price</span>
            <span>usd</span>
            <span>trader</span>
            <span>tx</span>
          </div>
          {trades.map(t => {
            const mine = !!me && t.from.toLowerCase() === me.toLowerCase();
            return (
              <div key={t.hash + t.from + t.baseAmount} className={`${cols} ${mine ? "bg-brand/15" : ""}`}>
                <span>{mine ? "⭐" : ""}</span>
                <span className="text-muted-foreground">{ago(t.at)}</span>
                <span className="text-brand">{version(pool.dex)}</span>
                <span className={t.kind === "buy" ? "text-good" : "text-bad"}>{t.kind.toUpperCase()}</span>
                <span>{num(t.baseAmount)}</span>
                <span>{usd(t.priceUsd)}</span>
                <span className={t.kind === "buy" ? "text-good" : "text-bad"}>{usd(t.usd)}</span>
                <a href={`https://basescan.org/address/${t.from}`} target="_blank" rel="noreferrer" className="hover:text-foreground">
                  {short(t.from)}
                </a>
                <a href={`https://basescan.org/tx/${t.hash}`} target="_blank" rel="noreferrer" className="fade-x overflow-hidden whitespace-nowrap text-muted-foreground hover:text-foreground">
                  {t.hash}
                </a>
              </div>
            );
          })}
        </div>
        )}
      </div>
    </Box>
  );
};

const MarketsBox = ({
  list,
  act,
  query,
  onQuery,
  pools,
  loading,
  error,
  cursor,
  onOpen,
}: {
  list: List;
  act: (k: string) => void;
  query: string;
  onQuery: (q: string) => void;
  pools: Pool[];
  loading: boolean;
  error?: string;
  cursor: number;
  onOpen: (p: Pool) => void;
}) => {
  const cols = "grid grid-cols-[1.5rem_minmax(9rem,1.4fr)_2.5rem_5rem_6rem_6rem_6rem_6rem_7rem_5.5rem] items-center gap-3";
  return (
    <Box
      title={
        <span className="flex items-center gap-4">
          <Key k="f" onClick={() => act("f")}>
            Markets
          </Key>
          <Key k="Tab" onClick={() => act("Tab")}>
            {LISTS.map(l => (
              <span key={l} className={`mr-2 ${l === list ? "text-foreground" : "text-muted-foreground"}`}>
                {l}
              </span>
            ))}
          </Key>
        </span>
      }
      className="flex min-h-0 flex-1 flex-col"
    >
      <label className="mb-2 flex items-center gap-2">
        <span className="text-brand">find</span>
        <input
          id="trenches-find"
          value={query}
          onChange={e => onQuery(e.target.value)}
          placeholder="token, symbol or address"
          className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
        />
      </label>
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="min-w-[980px] tabular-nums">
          <div className={`${cols} sticky top-0 bg-background text-sky-400`}>
            <span />
            <span>token</span>
            <span>pool</span>
            <span>age</span>
            <span>price</span>
            <span>mkt cap</span>
            <span>liq</span>
            <span>vol 1h</span>
            <span>txns 5m</span>
            <span>5m</span>
          </div>
          {error && !pools.length ? <p className="text-bad">{error}</p> : null}
          {loading ? <p className="text-muted-foreground">loading pairs…</p> : null}
          {!loading && !pools.length && !error ? <p className="text-muted-foreground">No Uniswap pairs on Base for that.</p> : null}
          {pools.map((p, i) => (
            <div key={p.address} data-pool={p.address} onClick={() => onOpen(p)} className={`${cols} cursor-pointer ${i === cursor ? "bg-brand/15" : "hover:bg-muted/50"}`}>
              <span className="text-brand">{i === cursor ? "›" : ""}</span>
              <span className="fade-x overflow-hidden whitespace-nowrap">
                <span className="text-foreground">{p.base.symbol}</span>
                <span className="text-muted-foreground">
                  /{p.quote.symbol} {p.base.name}
                </span>
              </span>
              <span className="text-brand">{version(p.dex)}</span>
              <span className="text-muted-foreground">{ago(p.createdAt)}</span>
              <span>{usd(p.priceUsd)}</span>
              <span>{usd(p.marketCap)}</span>
              <span>{usd(p.liquidity)}</span>
              <span>{usd(p.volume.h1)}</span>
              <span>
                <span className="text-good">{p.txns.m5.buys}</span>
                <span className="text-muted-foreground">/</span>
                <span className="text-bad">{p.txns.m5.sells}</span>
              </span>
              <span className={tone(p.change.m5)}>{pct(p.change.m5)}</span>
            </div>
          ))}
        </div>
      </div>
    </Box>
  );
};

const KeyBar = ({ inPool, act }: { inPool: boolean; act: (k: string) => void }) => (
  <footer className="flex items-center gap-5 border border-brand/70 px-3 py-2">
    <div className="fade-x flex min-w-0 flex-1 gap-5 overflow-x-auto">
      <Key k="b" onClick={() => act("b")} color="text-good">
        buy
      </Key>
      {inPool ? (
        <>
          <Key k="s" onClick={() => act("s")} color="text-bad">
            sell
          </Key>
          <Key k="x" onClick={() => act("x")}>
            sell-all
          </Key>
          <Key k="Esc" onClick={() => act("Escape")}>
            back
          </Key>
        </>
      ) : (
        <Key k="Enter" onClick={() => act("Enter")}>
          open
        </Key>
      )}
      <Key k="f" onClick={() => act("f")}>
        find
      </Key>
      <Key k="?" onClick={() => act("?")}>
        help
      </Key>
      <Key k="T" onClick={() => act("T")}>
        theme
      </Key>
      <Key k="W" onClick={() => act("W")}>
        wallet
      </Key>
    </div>
    <span className="hidden shrink-0 text-muted-foreground sm:block">{`${pkg.version}-${COMMIT}`}</span>
  </footer>
);

export const Trade = () => {
  const wallet = useWallet();
  const [poolAddress, setPoolAddress] = useState(() => new URLSearchParams(location.search).get("pool")?.toLowerCase() ?? null);
  const [seed, setSeed] = useState<Pool>();
  const [listRaw, setList] = useStored("trenches.list", "trending");
  const list = (LISTS.includes(listRaw as List) ? listRaw : "trending") as List;
  const [size, setSize] = useStored("trenches.quickBuy", "0.001");
  const [sellPctRaw, setSellPct] = useStored("trenches.sellPct", "50");
  const sellPct = Number(sellPctRaw) || 50;
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [cursor, setCursor] = useState(0);
  const [finder, setFinder] = useState(false);
  const [help, setHelp] = useState(false);
  const [themes, setThemes] = useState(false);
  const [status, setStatusRaw] = useState<Status>();
  const [logs, setLogs] = useState<LogLine[]>([]);
  const [panelRaw, setPanel] = useStored("trenches.panel", "t");
  const panel = (["t", "c", "o", "l"].includes(panelRaw) ? panelRaw : "t") as PanelId;
  const setStatus = (s: Status) => (setStatusRaw(s), setLogs(l => [...l.slice(-199), { ...s, at: Date.now() }]));
  const [refresh, setRefresh] = useState(0);
  pushStatus = setStatus;

  useEffect(() => {
    const id = setTimeout(() => setSearch(query.trim()), 350);
    return () => clearTimeout(id);
  }, [query]);

  const open = (address: string | null) => {
    setPoolAddress(address);
    const url = new URL(location.href);
    if (address) url.searchParams.set("pool", address);
    else url.searchParams.delete("pool");
    history.pushState(null, "", url);
  };
  useEffect(() => {
    const onPop = () => setPoolAddress(new URLSearchParams(location.search).get("pool"));
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);

  const markets = usePoll(() => (search ? searchPools(search) : list === "new" ? newPools() : trendingPools()), [list, search], search ? 30_000 : 15_000);
  const pools = useMemo(() => {
    const v = markets.value ?? [];
    if (search || list === "new") return v;
    return [...v].sort(list === "top" ? (a, b) => b.liquidity - a.liquidity : (a, b) => b.volume.h1 - a.volume.h1);
  }, [markets.value, list, search]);
  useEffect(() => setCursor(0), [list, search]);
  const highlighted = pools[cursor];
  useEffect(() => {
    if (highlighted) document.querySelector(`[data-pool="${highlighted.address}"]`)?.scrollIntoView({ block: "nearest" });
  }, [highlighted?.address]);

  const fetched = usePoll(() => (poolAddress ? poolByAddress(poolAddress) : Promise.resolve(undefined)), [poolAddress], 15_000);
  const pool = poolAddress ? (fetched.value ?? (seed?.address === poolAddress ? seed : undefined)) : undefined;
  const tape = usePoll(() => (pool ? poolTrades(pool.address, pool.base.address) : Promise.resolve([] as Fill[])), [pool?.address], 5_000);
  const trades = tape.value ?? [];
  const mine = wallet.account ? trades.filter(t => t.from.toLowerCase() === wallet.account!.toLowerCase()) : [];
  const balances = useBalances(wallet.account, pool?.base.address, refresh);
  const sellAmount = (p: number) => (balances ? (balances.token * BigInt(p)) / 100n : 0n);
  const done = () => setRefresh(r => r + 1);

  const act = (k: string): boolean | void => {
    if (k === "?") setHelp(true);
    else if (k === "T") setThemes(true);
    else if (k === "W") wallet.account ? disconnect() : connect().catch(e => setStatus({ tone: "bad", text: (e as Error).message }));
    else if (k === "f" || k === "k" || k === "n") {
      if (pool) open(null);
      setFinder(true);
      if (k === "k") setList("top");
      else if (k === "n") setList("new");
      else setTimeout(() => document.getElementById("trenches-find")?.focus(), 0);
    } else if (k === "[") setSize(stepSize(size, -1));
    else if (k === "]") setSize(stepSize(size, 1));
    else if (k === "(") setSellPct(String(stepPct(sellPct, -1)));
    else if (k === ")") setSellPct(String(stepPct(sellPct, 1)));
    else if (k === "t" || k === "c" || k === "o" || k === "l") (setPanel(k), setFinder(false));
    else if (k === "Escape" && pool) open(null);
    else if (k === "Escape" && finder) setFinder(false);
    else if (k === "Tab" && finder && !pool) setList(LISTS[(LISTS.indexOf(list) + 1) % LISTS.length]!);
    else if ((k === "ArrowDown" || k === "j") && finder && !pool) setCursor(c => Math.min(pools.length - 1, c + 1));
    else if (k === "ArrowUp" && finder && !pool) setCursor(c => Math.max(0, c - 1));
    else if (k === "Enter" && finder && !pool && highlighted) (setSeed(highlighted), open(highlighted.address));
    else if (k === "b") {
      const target = pool ?? (finder ? highlighted : undefined);
      if (target) trade(target, "buy", parseEther(size || "0"), wallet.account, done);
    } else if (k === "s" && pool) trade(pool, "sell", sellAmount(sellPct), wallet.account, done);
    else if (k === "x" && pool) trade(pool, "sell", sellAmount(100), wallet.account, done);
    else return false;
  };
  useKeys(e => act(e.key), [pool, pools, highlighted, size, sellPct, balances, wallet.account, list, finder, panel]);

  const tabs = <PanelKeys panel={panel} act={act} />;

  return (
    <main className="flex h-screen flex-col gap-4 bg-background p-3 font-mono text-[14px] leading-6 sm:p-5">
      <Header onHelp={() => setHelp(true)} />
      <div className="grid gap-4 lg:grid-cols-2">
        <WalletBox pool={pool} mine={mine} refresh={refresh} />
        {pool ? (
          <PoolBox pool={pool} />
        ) : poolAddress ? (
          <Box title="Pool">
            <p className="px-2 py-1 text-muted-foreground">{fetched.error ?? "loading pool…"}</p>
          </Box>
        ) : (
          <EmptyPool act={act} />
        )}
      </div>
      <SettingsBox size={size} sellPct={sellPct} act={act} status={status} />
      {finder && !pool ? (
        <MarketsBox
          list={list}
          act={act}
          query={query}
          onQuery={setQuery}
          pools={pools}
          loading={!markets.value && !markets.error}
          error={markets.error}
          cursor={cursor}
          onOpen={p => (setSeed(p), open(p.address))}
        />
      ) : panel === "l" ? (
        <LogsBox logs={logs} right={tabs} />
      ) : !pool ? (
        <EmptyTrades act={act} right={tabs} />
      ) : panel === "c" ? (
        <ChartBox pool={pool} right={tabs} />
      ) : panel === "o" ? (
        <TradesBox pool={pool} trades={mine} me={wallet.account} title={`Orders (${mine.length})`} right={tabs} empty={wallet.account ? "no orders from your wallet in this pool yet" : "connect a wallet to see your orders"} />
      ) : (
        <TradesBox pool={pool} trades={trades} me={wallet.account} right={tabs} />
      )}
      <KeyBar inPool={!!pool} act={act} />
      <ShortcutsOverlay open={help} onClose={() => setHelp(false)} />
      <ThemeMenu open={themes} onClose={() => setThemes(false)} />
    </main>
  );
};
