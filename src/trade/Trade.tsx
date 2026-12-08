import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSync } from "./useSync";
import { erc20Abi, formatEther, formatUnits, parseEther, type Address } from "viem";
import pkg from "../../package.json";
import { CHAIN_LOGOS } from "./chainLogos";
import hederaLogo from "../assets/chains/hedera.svg";
import { ShortcutsOverlay, ThemeMenu } from "../components/shell";
import { Docs } from "./Docs";
import { shortcutRows } from "./keys";
import { ChevronDown } from "lucide-react";
import { MarketHead } from "./MarketHead";
import { TokenPools } from "./TokenPools";
import { NAV_SEARCH, NavSearch } from "./NavSearch";
import { AGES, DEFAULT_FILTERS, HEDERA_FILTERS, defaultFilters, FLAG_TEXT, LIQUIDITY, LISTS, PAIRS, flags, listSort, nextSort, rank, sortPools, sources, type Filters, type Flag, type List, type Sort, type SortKey } from "./discover";
import { ago, topPools, newPools, poolByAddress, poolTrades, tokenPool, tokenTrades, poolLabel, type TokenPool, searchPools, priceText, trendingPools, usd, type Pool, type Trade as Fill, explorer, explorerName, marketChain, setMarketNetwork } from "./market";
import { evmById, isEvmKey, type EvmKey } from "./chains";
import { ethPriceUsd } from "./ethPrice";
import { NATIVE, Reverted, execute, getQuote } from "./swap";
import { Agents } from "./Agents";
import { AgentModal } from "./AgentModal";
import { agentFills, walletFills } from "./hederaTrades";
import { AgentBox, BoardBox, useBoard } from "./Leaderboard";
import { LogsBox, mergeLogs, type LogLine, type Status } from "./Logs";
import { costOfEth, fromEthSide, isEthPool, paysEth, tradedCoin } from "./ethPool";
import { useLive } from "./live";
import { Pnl } from "./Pnl";
import { totalUsd, usePortfolio } from "./portfolio";
import { loadTrades, useTrades, type LedgerTrade } from "./ledger";
import { pnlPop } from "./pop";
import { Pops, showPop } from "./Pops";
import { ChartBox, priceOf } from "./PriceChart";
import { ProposalModal, useProposal } from "./Approve";
import { HederaModal, clearHederaId, hederaIdOf } from "./HederaApprove";
import { HederaWallet, useHederaAccount } from "./Hedera";
import { buyOnHedera as hederaBuy, sellOnHedera as hederaSell } from "./hederaSwap";
import { ChainPicker } from "./ChainPicker";
import { CardCollection } from "./Cards";
import { MoveModal } from "./MoveModal";
import { EnsName } from "./EnsName";
import { isActive, pendingLink, useConnections, type Pending } from "./connections";
import { recordTrade } from "./record";
import { countSince, isEth, type Swap } from "./swaps";
import { Trader } from "./Trader";
import { TokenIcon, Action, Avatar, Box, Field, INPUT, Key, Modal, num, pct, short, tone, useKeys, usePoll, useStored } from "./ui";
import { FORK, LOGIN_BLOCKED, connect, disconnect, openLogin, logout, publicClient, setWalletChain, useBalances, useWallet, walletChain } from "./wallet";

const SpendModal = process.env.NODE_ENV === "production" ? undefined : lazy(() => import("./Spend"));

type PanelId = "a" | "t" | "c" | "o" | "l";
type View = "trade" | "board" | "pnl" | "docs";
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

const version = (dex: string) => dex.match(/v\d/)?.[0] ?? "";

const trade = async (pool: Pool, side: "buy" | "sell", amount: bigint, account: Address | undefined, onDone?: () => void, proposal?: string) => {
  if (!account) return connect().catch(e => pushStatus({ tone: "bad", text: (e as Error).message }));
  const coin = tradedCoin(pool);
  if (isEth(coin)) return pushStatus({ tone: "bad", text: "Both sides of this pool are ETH" });
  if (isEthPool(pool) && proposal) return pushStatus({ tone: "bad", text: "Agents cannot trade ETH pools yet" });
  if (amount <= 0n) return pushStatus({ tone: "bad", text: `Nothing to ${side}` });
  const eth = paysEth(pool, side);
  const name = isEthPool(pool) ? "ETH" : pool.base.symbol;
  const label = `${side} ${name}`;
  try {
    pushStatus({ tone: "info", text: `${label} · quoting` });
    if (!eth && account) {
      const held = await publicClient.readContract({ address: coin.address as Address, abi: erc20Abi, functionName: "balanceOf", args: [account] });
      if (held < amount) throw new Error(`you pay with ${coin.symbol} here. It costs ${num(Number(formatUnits(amount, coin.decimals)), 4)} and you have ${num(Number(formatUnits(held, coin.decimals)), 4)}`);
    }
    const [tokenIn, tokenOut] = eth ? [NATIVE, coin.address] : [coin.address, NATIVE];
    const attempt = async (noHooks: boolean) => {
      const q = await getQuote(tokenIn, tokenOut, amount, account, noHooks);
      const out = Number(formatUnits(BigInt(q.quote.output.amount), eth ? coin.decimals : 18));
      pushStatus({ tone: "info", text: `${label} · ${num(out)} ${eth ? coin.symbol : "ETH"}` });
      return { out, hash: await execute(q, account, step => pushStatus({ tone: "info", text: `${label} · ${step}` })) };
    };
    const { out, hash } = await attempt(false).catch(async e => {
      if (!(e instanceof Reverted)) throw e;
      pushStatus({ tone: "bad", text: `${label} · a pool on the route refused the swap, trying again without hook pools`, hash: e.hash });
      return attempt(true);
    });
    pushStatus({ tone: "good", text: `${side === "buy" ? "bought" : "sold"} ${name}`, hash });
    const result = { hash, eth: eth ? Number(formatEther(amount)) : out };
    recordTrade(coin, eth ? "buy" : "sell", account, hash, proposal).then(t => isEthPool(pool) || showPop(pnlPop(t, loadTrades())), e => pushStatus({ tone: "bad", text: `${label} went through, but PnL missed it · ${(e as Error).message.slice(0, 100)}`, hash }));
    onDone?.();
    return result;
  } catch (e) {
    const message = ((e as { shortMessage?: string }).shortMessage ?? (e as Error).message).slice(0, 160);
    pushStatus({ tone: "bad", text: `${label} · ${message}` });
    return { error: message };
  }
};

export const tradeOn = trade;
export const onTradeStatus = (f: (s: Status) => void) => {
  pushStatus = f;
};

const login = () => {
  try {
    openLogin();
  } catch (e) {
    pushStatus({ tone: "bad", text: (e as Error).message });
  }
};

const ProfileModal = ({ onAgents, onClose }: { onAgents: () => void; onClose: () => void }) => {
  const { profile, account } = useWallet();
  const leave = (then: () => void) => (onClose(), then());
  return (
    <Modal title="Profile" wide onClose={onClose}>
      <div className="flex items-center gap-4 pb-3">
        <Avatar profile={profile} className="size-14 text-xl" />
        <div className="min-w-0">
          <div className="fade-x overflow-hidden pr-8 whitespace-nowrap">{profile?.name ?? "No name yet"}</div>
          {profile?.handle ? (
            <a href={`https://x.com/${profile.handle}`} target="_blank" rel="noreferrer" className="text-sky-400">
              @{profile.handle}
            </a>
          ) : null}
        </div>
      </div>
      <Field label="Wallet" fade>{account ?? "not connected"}</Field>
      <div className="mt-3 flex flex-wrap gap-3">
        {profile?.handle ? null : <Action onClick={() => leave(login)}>Add X account</Action>}
        <Action onClick={() => leave(() => void logout().catch(e => pushStatus({ tone: "bad", text: (e as Error).message })))}>Log out</Action>
      </div>
      <CardCollection onAgents={onAgents} />
    </Modal>
  );
};

const AgentStatus = ({ onAgents, onPending }: { onAgents: () => void; onPending: (p: Pending) => void }) => {
  const { agents, pending } = useConnections();
  const called = agents.filter(a => a.last);
  const active = called.filter(a => isActive(a)).length;
  if (pending[0])
    return (
      <button type="button" onClick={() => onPending(pending[0]!)} className="whitespace-nowrap text-good hover:text-foreground">
        ● {pending.length} to approve
      </button>
    );
  if (!agents.length) return null;
  const shown = active || called.length;
  const label = shown ? `${shown} ${shown === 1 ? "agent" : "agents"}${active ? "" : " quiet"}` : "waiting for hello";
  return (
    <button type="button" onClick={onAgents} title={active ? "Used trenches in the last 10 minutes" : "Has not used trenches in the last 10 minutes"} className={`whitespace-nowrap hover:text-foreground ${active ? "text-good" : "text-muted-foreground"}`}>
      {active ? "●" : "○"} {label}
    </button>
  );
};

const Header = ({ onHelp, onProfile, onAgent, onPending, onOpenPool, view, act, onHedera }: { onHelp: () => void; onProfile: () => void; onAgent: () => void; onPending: (p: Pending) => void; onOpenPool: (p: Pool) => void; view: View; act: (k: string) => void; onHedera: boolean }) => {
  const { profile } = useWallet();
  const block = usePoll(async () => {
    const t = performance.now();
    const n = await publicClient.getBlockNumber();
    return { n, ms: Math.round(performance.now() - t) };
  }, [], 4_000);
  return (
    <Box
      title={
        <span className={`fade-x flex min-w-0 items-center gap-4 overflow-x-auto whitespace-nowrap max-[52.5rem]:pr-8 min-[52.5rem]:mask-none! ${profile ? "max-[52.5rem]:mr-28" : "max-[52.5rem]:mr-16"}`}>
          <Key k="?" onClick={onHelp}>
            Trenches Bot
          </Key>
          <button type="button" onClick={() => view !== "trade" && act(view === "pnl" ? "L" : view === "docs" ? "D" : "B")} className={view === "trade" ? "text-foreground" : "text-muted-foreground hover:text-foreground"}>
            Trade
          </button>
          <Key k="L" onClick={() => view === "pnl" || act("L")}>
            <span className={view === "pnl" ? "text-foreground" : "text-muted-foreground"}>PnL</span>
          </Key>
          <Key k="B" onClick={() => view === "board" || act("B")}>
            <span className={view === "board" ? "text-foreground" : "text-muted-foreground"}>Leaderboard</span>
          </Key>
          <Key k="S" onClick={() => act("S")}>
            <span className="text-muted-foreground">Settings</span>
          </Key>
          <NavSearch onOpen={onOpenPool} />
        </span>
      }
      right={
        <>
          <AgentStatus onAgents={onAgent} onPending={onPending} />
          {profile ? null : (
            <button type="button" onClick={login} className="whitespace-nowrap text-brand hover:text-foreground">
              Log in
            </button>
          )}
        </>
      }
    >
      <div className="flex items-center justify-between gap-4">
        <a href="/" className="display flex min-w-0 items-center gap-[0.3em] text-[clamp(1.375rem,6vw,4rem)] text-brand leading-none">
          <svg viewBox="0 0 8 14" fill="currentColor" shapeRendering="crispEdges" aria-hidden className="h-[0.72em] shrink-0">
            <path d="M0 0h4v7H0zM4 7h4v7H4z" />
          </svg>
          TRENCHES
        </a>
        <div className="flex shrink-0 items-center gap-4 sm:gap-6">
          <div className="text-right leading-snug">
            <button type="button" title="Change chain (C)" onClick={() => act("C")} className="flex items-center justify-end gap-2 whitespace-nowrap text-brand hover:text-foreground">
              <span>[C]</span>
              <img src={onHedera ? hederaLogo : CHAIN_LOGOS[marketChain().key]} alt="" className="size-3" />
              {onHedera ? "Hedera testnet" : FORK && marketChain().key === "base" ? "Base Fork" : `${marketChain().name} Mainnet`}
            </button>
            <div>
              <span className={block.value && block.value.ms < 300 ? "text-good" : "text-brand"}>{block.value ? `${block.value.ms}ms` : "…"}</span> latency
            </div>
            <div>
              <span className="tabular-nums">{block.value ? String(block.value.n) : "…"}</span> block
            </div>
          </div>
          {profile ? (
            <button type="button" onClick={onProfile} aria-label="Profile">
              <Avatar profile={profile} className="size-10 sm:size-12" />
            </button>
          ) : null}
        </div>
      </div>
    </Box>
  );
};

const amount = (n: number) => n.toLocaleString("en-US", { maximumSignificantDigits: 4, notation: n >= 1e5 ? "compact" : "standard" });

const Stats = ({ children }: { children: ReactNode }) => (
  <div className="@container">
    <div className="grid grid-cols-2 gap-x-5 @xl:grid-cols-3">{children}</div>
  </div>
);

const Stat = ({ label, className = "", order = "", children }: { label: string; className?: string; order?: string; children: ReactNode }) => (
  <div className={`flex min-w-0 justify-between gap-2 whitespace-nowrap @xl:justify-start ${order}`}>
    <span className="max-w-20 shrink-0 overflow-hidden text-brand @xl:min-w-16 @3xl:min-w-20">{label}</span>
    <span className={`min-w-0 overflow-hidden tabular-nums ${className}`}>{children}</span>
  </div>
);

const Balance = ({ label, held, worth }: { label: string; held?: number; worth?: number }) => (
  <Stat label={label} className="flex h-6 flex-wrap gap-x-2 @max-xl:justify-end">
    <span>{held === undefined ? "—" : amount(held)}</span>
    {held === undefined || worth === undefined ? null : <span className="text-muted-foreground">{usd(worth)}</span>}
  </Stat>
);

const StatRow = ({ label, className = "", row = "", children }: { label: string; className?: string; row?: string; children: ReactNode }) => (
  <div className={`col-span-full flex min-w-0 gap-2 whitespace-nowrap ${row}`}>
    <span className="w-20 shrink-0 text-brand @xl:w-16 @3xl:w-20">{label}</span>
    <span className={`min-w-0 flex-1 overflow-hidden fade-x ${className}`}>{children}</span>
  </div>
);

const copyAddress = (address: string) =>
  navigator.clipboard.writeText(address).then(
    () => pushStatus({ tone: "good", text: "Address copied." }),
    () => pushStatus({ tone: "bad", text: "Could not copy the address." }),
  );

const WalletBox = ({ pool, mine, refresh, status }: { pool?: Pool; mine: Fill[]; refresh: number; status?: Status }) => {
  const name = useConnections().names[""];
  const wallet = useWallet();
  const { account } = wallet;
  const quote = pool && !(isEth(pool.quote) && pool.quote.symbol.toUpperCase() === "ETH") ? pool.quote : undefined;
  const balances = useBalances(account, pool?.base.address, refresh, quote?.address);
  const token = balances && pool ? Number(formatUnits(balances.token, pool.base.decimals)) : 0;
  const bought = mine.filter(t => t.kind === "buy").reduce((s, t) => s + t.usd, 0);
  const sold = mine.filter(t => t.kind === "sell").reduce((s, t) => s + t.usd, 0);
  const value = pool ? token * pool.priceUsd : 0;
  const other = balances && quote ? Number(formatUnits(balances.quote, quote.decimals)) : 0;
  const otherUsd = pool ? other * pool.quoteUsd : 0;
  const eth = balances ? Number(formatUnits(balances.eth, 18)) : 0;
  const price = usePoll(() => ethPriceUsd(publicClient), [], 30_000).value;
  const net = mine.reduce((s, t) => s + (t.kind === "buy" ? t.baseAmount : -t.baseAmount), 0);
  const pnl = sold + (pool && isEthPool(pool) ? net * pool.priceUsd : value) - bought;
  const holdings = usePortfolio(account, pool ? [pool.base.address, pool.quote.address] : [], refresh);
  const worth = holdings && totalUsd(holdings, pool ? { [pool.base.address]: pool.priceUsd } : {});
  const open = () => connect().catch(e => pushStatus({ tone: "bad", text: (e as Error).message }));
  return (
    <Box
      title={<Key k="W" onClick={() => (account ? disconnect() : open())}>Wallet</Key>}
      right={worth === undefined ? null : <span title="ETH, WETH, USDC and the coins you trade here" className="whitespace-nowrap tabular-nums"><span className="text-muted-foreground max-sm:hidden">Portfolio </span>{priceText(worth)}</span>}
    >
      <Stats>
        {account ? (
          <>
            <StatRow label="Account">
              <button type="button" onClick={() => copyAddress(account)} title="Copy address" className="text-sky-400 hover:text-foreground">
                {account}
              </button>
            </StatRow>
            {name ? <StatRow label="Name"><EnsName {...name} /></StatRow> : null}
            <Balance label="ETH" held={balances ? eth : undefined} worth={price ? eth * price : undefined} />
            {pool ? <Balance label={pool.base.symbol} held={balances ? token : undefined} worth={value} /> : null}
            {quote ? <Balance label={quote.symbol} held={balances ? other : undefined} worth={otherUsd} /> : null}
            {pool && mine.length ? (
              <>
                <Stat label="PnL" className={tone(pnl)}>{`${pnl >= 0 ? "+" : "-"}${usd(Math.abs(pnl))}`}</Stat>
                <Stat label="Bought">{usd(bought)}</Stat>
                <Stat label="Sold">{usd(sold)}</Stat>
              </>
            ) : null}
          </>
        ) : (
          <div className="col-span-full text-sky-400">
            <Key k="W" onClick={open} color="text-sky-400">
              connect a wallet
            </Key>
          </div>
        )}
        <StatRow label="Status" className={status?.tone === "bad" ? "text-bad" : status?.tone === "good" ? "text-good" : ""}>
          <span role="status">{status?.text ?? "Ready."}</span>
          {status?.hash ? (
            <a href={explorer("tx", status.hash)} target="_blank" rel="noreferrer" className="ml-2 text-sky-400 underline">
              {explorerName()}
            </a>
          ) : null}
        </StatRow>
      </Stats>
    </Box>
  );
};

type Count = { buys: number; sells: number };
type Counts = { "1m"?: Count; "15m"?: Count };
const PERIODS = ["1m", "5m", "15m", "1h"] as const;

const Txns = ({ pool, counts }: { pool: Pool; counts: Counts }) => {
  const [saved, setSpan] = useStored("trenches.txns", "5m");
  const span = PERIODS.find(p => p === saved) ?? "5m";
  const shown = { ...counts, "5m": pool.txns.m5, "1h": pool.txns.h1 }[span];
  return (
    <>
      <Stat label="Txns" order="@max-xl:order-1">
        {shown ? (
          <>
            <span title="Buys" className="text-good">
              {shown.buys.toLocaleString("en-US")}
              <span className="hidden @3xl:inline"> buys</span>
            </span>
            <span className="text-muted-foreground"> / </span>
            <span title="Sells" className="text-bad">
              {shown.sells.toLocaleString("en-US")}
              <span className="hidden @3xl:inline"> sells</span>
            </span>
          </>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </Stat>
      <Stat label="Period" order="@max-xl:order-1" className="flex gap-1 @xl:gap-2 @3xl:gap-3">
        {PERIODS.map(s => (
          <button key={s} type="button" aria-pressed={s === span} onClick={() => setSpan(s)} className={s === span ? "text-foreground underline underline-offset-4" : "text-muted-foreground hover:text-foreground"}>
            {s}
          </button>
        ))}
      </Stat>
    </>
  );
};

const BESIDE_LOGO = "max-sm:col-span-full max-sm:pl-[5.5rem]";

const PoolBox = ({ pool, counts, menu, onMenu, onPick, onAll }: { pool: Pool; counts: Counts; menu: boolean; onMenu: (open: boolean) => void; onPick: (p: Pool) => void; onAll: () => void }) => (
  <Box
    title={
      <span className="relative">
        <button type="button" title="Pools (p)" aria-expanded={menu} onClick={() => onMenu(!menu)} className="inline-flex items-center gap-2 whitespace-nowrap hover:text-foreground">
          {pool.base.symbol} <span className="text-muted-foreground max-sm:hidden">{pool.base.name}</span>
          <ChevronDown className={`size-3.5 text-muted-foreground transition-transform ${menu ? "rotate-180" : ""}`} />
        </button>
        {menu ? <TokenPools token={pool.base.address} current={pool.address} whole={"poolCount" in pool} onPick={onPick} onAll={onAll} onClose={() => onMenu(false)} /> : null}
      </span>
    }
    right={
      <span className="whitespace-nowrap tabular-nums">
        <span className="text-muted-foreground">Mkt Cap </span>
        {pool.marketCap ? usd(pool.marketCap) : "-"}
      </span>
    }
  >
    <div className="relative flex items-center gap-5">
      <span className="text-[4rem] leading-none max-sm:absolute max-sm:top-0 max-sm:left-0 max-sm:text-[3rem]">
        <TokenIcon key={pool.base.address} token={pool.base} className="size-[4.5rem] sm:size-24" />
      </span>
      <div className="min-w-0 flex-1">
        <Stats>
          <StatRow label="Token" row={BESIDE_LOGO}>
            <a href={explorer("token", pool.base.address)} target="_blank" rel="noreferrer" title={pool.base.name} className="hover:text-foreground">
              {pool.base.address}
            </a>
          </StatRow>
          <Stat label="Price" order={BESIDE_LOGO}>{priceText(pool.priceUsd)}</Stat>
          <Stat label="Age" order={BESIDE_LOGO}>{ago(pool.createdAt)}</Stat>
          <Stat label="Liquidity">{usd(pool.liquidity)}</Stat>
          <Txns pool={pool} counts={counts} />
          <Stat label="Vol 24h">{usd(pool.volume24)}</Stat>
          <div className="col-span-full flex min-w-0 gap-2 whitespace-nowrap @max-xl:order-1">
            <span className="hidden w-16 shrink-0 text-brand @xl:inline @3xl:w-20">Change</span>
            <span className="flex min-w-0 flex-1 justify-between overflow-hidden tabular-nums @xl:justify-start @xl:gap-5">
              {(["m5", "h1", "h6", "h24"] as const).map(f => (
                <span key={f}>
                  <span className="text-muted-foreground">{f.slice(1) + f[0]} </span>
                  <span className={tone(pool.change[f])}>{pct(pool.change[f])}</span>
                </span>
              ))}
            </span>
          </div>
        </Stats>
      </div>
    </div>
  </Box>
);

const EmptyPool = ({ act }: { act: (k: string) => void }) => (
  <Box title={<Key k="p">Pool</Key>}>
    <div className="flex flex-wrap gap-x-6 text-sky-400">
      <Key k="f" onClick={() => act("f")} color="text-sky-400">
        find tokens
      </Key>
      <Key k="k" onClick={() => act("k")} color="text-sky-400">
        top tokens
      </Key>
      <Key k="n" onClick={() => act("n")} color="text-sky-400">
        new tokens
      </Key>
    </div>
  </Box>
);

const EmptyTrades = ({ act, right }: { act: (k: string) => void; right?: ReactNode }) => {
  const { account } = useWallet();
  return (
  <Box title="Trades (0) ⭐ = you" right={right} className="flex min-h-0 flex-1 flex-col">
    <div className="pt-4 text-center italic">
      <p className="text-sky-400">
        press{" "}
        {account ? null : (
          <>
            <Key k="W" onClick={() => act("W")} color="text-sky-400" /> to connect a wallet, then{" "}
          </>
        )}
        <Key k="f" onClick={() => act("f")} color="text-sky-400" /> or{" "}
        <Key k="k" onClick={() => act("k")} color="text-sky-400" /> to pick a token
      </p>
      <p className="text-muted-foreground">{account ? "nothing trades until you do" : "nothing trades until you do both"}</p>
    </div>
  </Box>
  );
};

const ETH_AMOUNT = /^\d*\.?\d+$/;

const SettingsModal = ({ size, sellPct, onSize, onSellPct, onClose }: { size: string; sellPct: number; onSize: (v: string) => void; onSellPct: (v: string) => void; onClose: () => void }) => {
  const [draft, setDraft] = useState(size);
  const valid = (v: string) => ETH_AMOUNT.test(v) && Number(v) > 0;
  const edit = (v: string) => {
    setDraft(v);
    if (valid(v)) onSize(v);
  };
  return (
    <Modal title="Settings" onClose={onClose}>
      <Field label="buy">
        <input aria-label="ETH per buy" inputMode="decimal" value={draft} onChange={e => edit(e.target.value.trim())} className={INPUT} /> ETH
      </Field>
      <Field label="sell">
        <span className="flex gap-4">
          {SELL_PCTS.map(p => (
            <button key={p} type="button" aria-pressed={p === sellPct} onClick={() => onSellPct(String(p))} className={p === sellPct ? "text-foreground underline" : "text-muted-foreground hover:text-foreground"}>
              {p}%
            </button>
          ))}
        </span>
      </Field>
      <Field label="slippage">auto</Field>
      <Field label="fee">0.5%</Field>
      <Field label="mode">manual</Field>
      <Field label="route" fade>Uniswap Trading API</Field>
      <p className={`my-2 ${valid(draft) ? "text-muted-foreground" : "text-bad"}`}>{valid(draft) ? "Saved in this browser." : `Enter an ETH amount. Still using ${size} ETH.`}</p>
      <Action onClick={onClose}>Done</Action>
    </Modal>
  );
};

const PANELS: [PanelId, string][] = [
  ["a", "agents"],
  ["t", "trades"],
  ["c", "chart"],
  ["o", "orders"],
  ["l", "logs"],
];

const ownFill = (t: LedgerTrade): Fill => ({
  hash: t.hash,
  kind: t.side,
  usd: Number(formatEther(BigInt(t.eth))) * t.ethUsd,
  baseAmount: Number(formatUnits(BigInt(t.tokens), t.decimals)),
  priceUsd: priceOf(t),
  from: t.account,
  at: new Date(t.ts).toISOString(),
});

const SHOWN = 300;
const SAUCE = "0.0.1183558";

const liveFill = (s: Swap, quoteUsd: number): Fill => ({
  hash: s.hash,
  kind: s.buy ? "buy" : "sell",
  usd: s.quote * quoteUsd,
  baseAmount: s.base,
  priceUsd: s.price * quoteUsd,
  from: "",
  at: new Date(s.ts * 1000).toISOString(),
});

const PanelKeys = ({ panel, act }: { panel: PanelId; act: (k: string) => void }) => (
  <>
    {PANELS.map(([k, name]) => (
      <button key={k} type="button" title={name} onClick={() => act(k)} className={k === panel ? "text-sky-400" : "text-brand/60 hover:text-brand"}>
        [{k}]
      </button>
    ))}
  </>
);

const TradesBox = ({ pool, trades, me, title, right, empty }: { pool: Pool; trades: Fill[]; me?: string; title?: string; right?: ReactNode; empty?: string }) => {
  const cols = "grid grid-cols-[3.5rem_6rem_3.5rem_8rem_6rem_8rem_1fr] gap-3";
  return (
    <Box title={title ?? `Trades (${trades.length}) ⭐ = you`} right={right} className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-auto">
        {empty && trades.length === 0 ? <p className="pt-4 text-center text-muted-foreground italic">{empty}</p> : (
        <div className="min-w-[860px] tabular-nums">
          <div className={`${cols} sticky top-0 z-10 bg-background text-sky-400 head-fade`}>
            <span>age</span>
            <span>pool</span>
            <span>action</span>
            <span>amount</span>
            <span>usd</span>
            <span>trader</span>
            <span>tx</span>
          </div>
          {trades.map(t => {
            const mine = !!me && t.from.toLowerCase() === me.toLowerCase();
            return (
              <div key={t.hash + t.from + t.baseAmount} className={`${cols} ${mine ? "bg-brand/15" : ""}`}>
                <span className="text-muted-foreground">{ago(t.at)}</span>
                <span className="fade-x overflow-hidden whitespace-nowrap text-brand">{t.pool ?? ((pool as TokenPool).top?.length > 1 ? poolLabel(pool) : version(pool.dex))}</span>
                <span className={t.kind === "buy" ? "text-good" : "text-bad"}>{t.kind.toUpperCase()}</span>
                <span>{num(t.baseAmount)}</span>
                <span className={t.kind === "buy" ? "text-good" : "text-bad"}>{usd(t.usd)}</span>
                <Trader hash={t.hash} from={t.from} mine={mine} />
                <a href={explorer("tx", t.hash)} target="_blank" rel="noreferrer" className="fade-x overflow-hidden whitespace-nowrap text-muted-foreground hover:text-foreground">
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

const WARNINGS: Flag[] = ["suspect", "thin", "dumping"];

const FlagIcons = ({ pool }: { pool: Pool }) => {
  const all = flags(pool);
  const warn = all.filter(f => WARNINGS.includes(f));
  return (
    <span className="flex gap-1.5 whitespace-nowrap">
      {warn.length ? <span title={warn.map(f => FLAG_TEXT[f]).join("\n")} aria-label={warn.join(", ")}>⚠️</span> : null}
      {all.includes("fresh") ? <span title={FLAG_TEXT.fresh} aria-label="fresh">🆕</span> : null}
      {all.includes("spike") ? <span title={FLAG_TEXT.spike} aria-label="spike">🔥</span> : null}
    </span>
  );
};

const MarketsBox = ({
  list,
  onList,
  act,
  query,
  onQuery,
  pools,
  loading,
  error,
  cursor,
  onOpen,
  filters,
  sort,
  onSort,
  onFilters,
}: {
  filters: Filters;
  sort: Sort;
  onSort: (key: SortKey) => void;
  onFilters: (f: Filters) => void;
  list: List;
  act: (k: string) => void;
  query: string;
  onQuery: (q: string) => void;
  pools: Pool[];
  loading: boolean;
  error?: string;
  cursor: number;
  onOpen: (p: Pool) => void;
  onList: (l: List) => void;
}) => {
  const cols = "grid grid-cols-[1.5rem_minmax(9rem,1.4fr)_6rem_6rem_6rem_6rem_7rem_5.5rem_5rem_4.5rem] items-center gap-3";
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!pools.length && scroller.current) scroller.current.scrollLeft = 0;
  }, [pools.length]);
  return (
    <Box
      title={
        <span className="flex items-center gap-4">
          <Key k="f" onClick={() => act("f")}>
            Markets
          </Key>
          <span className="flex items-center gap-2 whitespace-nowrap">
            <span className="text-brand">[Tab]</span>
            {LISTS.map(l => (
              <button key={l} type="button" aria-pressed={l === list} onClick={() => onList(l)} className={l === list ? "text-foreground" : "text-muted-foreground hover:text-foreground"}>
                {l}
              </button>
            ))}
          </span>
        </span>
      }
      className="flex min-h-0 flex-1 flex-col"
    >
      <label className="mb-2 flex items-center gap-2">
        <span className="text-brand">find</span>
        <input
          id="trenches-find"
          type="search"
          name="pool-search"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          data-1p-ignore
          data-lpignore="true"
          value={query}
          onChange={e => onQuery(e.target.value)}
          placeholder="token, symbol or address"
          className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
        />
      </label>
      <div ref={scroller} className={`min-h-0 overflow-auto ${pools.length ? "flex-1" : ""}`}>
        <div className="min-w-[980px] tabular-nums">
          <MarketHead cols={cols} sort={sort} onSort={onSort} filters={filters} onFilters={onFilters} />
          {pools.map((p, i) => (
            <div key={p.address} data-pool={p.address} onClick={() => onOpen(p)} className={`${cols} cursor-pointer ${i === cursor ? "bg-brand/15" : "hover:bg-muted/50"}`}>
              <span className="text-brand">{i === cursor ? "›" : ""}</span>
              <span className="fade-x flex min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap">
                <TokenIcon token={p.base} />
                <span className="text-foreground">{p.base.symbol}</span>
                <span className="text-muted-foreground">{p.base.name}</span>
              </span>
              <span>{priceText(p.priceUsd)}</span>
              <span>{p.marketCap ? usd(p.marketCap) : "-"}</span>
              <span>{usd(p.liquidity)}</span>
              <span>{usd(p.volume.h1)}</span>
              <span>
                <span className="text-good">{p.txns.m5.buys}</span>
                <span className="text-muted-foreground">/</span>
                <span className="text-bad">{p.txns.m5.sells}</span>
              </span>
              <span className={tone(p.change.m5)}>{pct(p.change.m5)}</span>
              <span className="text-muted-foreground">{ago(p.createdAt)}</span>
              <FlagIcons pool={p} />
            </div>
          ))}
        </div>
      </div>
      {pools.length ? null : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
          {loading ? (
            <p className="text-muted-foreground italic">loading pairs</p>
          ) : error ? (
            <p className="text-bad">{error}</p>
          ) : (
            <>
              <p className="text-muted-foreground">No pairs match these filters.</p>
              <button type="button" onClick={() => onFilters(defaultFilters())} className="text-brand hover:text-foreground">
                reset filters
              </button>
            </>
          )}
        </div>
      )}
    </Box>
  );
};

const KeyBar = ({ unit = "ETH", inPool, ethPaid, board, size, sellPct, act }: { unit?: string; inPool: boolean; ethPaid?: string; board: boolean; size: string; sellPct: number; act: (k: string) => void }) => (
  <footer className="flex items-center gap-5 border border-brand/70 px-3 py-2">
    <div className="fade-x flex min-w-0 flex-1 gap-5 overflow-x-auto">
      {board ? (
        <>
          <Key k="Esc" onClick={() => act("Escape")}>
            back
          </Key>
          <Key k="↑ ↓">pick</Key>
        </>
      ) : (
        <Key k="b" onClick={() => act("b")} color="text-good">
          buy {size} {unit}{ethPaid ? ` with ${ethPaid}` : ""}
        </Key>
      )}
      {inPool && !board ? (
        <>
          <Key k="s" onClick={() => act("s")} color="text-bad">
            sell {ethPaid ? `${size} ETH for ${ethPaid}` : `${sellPct}%`}
          </Key>
          {ethPaid ? null : (
            <Key k="x" onClick={() => act("x")}>
              sell-all
            </Key>
          )}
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
      <Key k="D" onClick={() => act("D")}>
        docs
      </Key>
      {SpendModal ? (
        <Key k="P" onClick={() => act("P")}>
          spend
        </Key>
      ) : null}
      <Key k="T" onClick={() => act("T")}>
        theme
      </Key>
      <Key k="W" onClick={() => act("W")}>
        wallet
      </Key>
      <Key k="M" onClick={() => act("M")}>
        move
      </Key>
    </div>
    <span className="hidden shrink-0 text-muted-foreground sm:block">{`${pkg.version}-${COMMIT}`}</span>
  </footer>
);

export const Trade = () => {
  const wallet = useWallet();
  useSync();
  const [tokenAddress, setTokenAddress] = useState(() => new URLSearchParams(location.search).get("token")?.toLowerCase() ?? null);
  const [poolAddress, setPoolAddress] = useState(() => (new URLSearchParams(location.search).get("token") ? null : (new URLSearchParams(location.search).get("pool")?.toLowerCase() ?? null)));
  const [seed, setSeed] = useState<Pool>();
  const [poolsMenu, setPoolsMenu] = useState(false);
  const [hederaId, setHederaId] = useState(() => hederaIdOf(location.href));
  const [networkRaw, setNetwork] = useStored("trenches.network", "base");
  const onHedera = networkRaw === "hedera";
  const evmKey: EvmKey = isEvmKey(networkRaw) ? networkRaw : "base";
  setMarketNetwork(onHedera ? "hedera-testnet" : evmKey);
  setWalletChain(evmKey);
  const [hbarSize, setHbarSize] = useStored("trenches.hbar", "5");
  const [hederaStatus, setHederaStatus] = useState<string>();
  const [hederaDone, setHederaDone] = useState<{ text: string; hash: string }>();
  const finishHedera = (text: string, hash: string) => (setHederaDone({ text, hash }), setHederaStatus(text));
  const hederaAcct = useHederaAccount(onHedera, wallet.account, hederaStatus);
  const hederaErr = (e: unknown) => setHederaStatus((e as Error).message === "log in first" ? "Log in first." : (e as Error).message);
  const [hederaRaw, setHederaRaw] = useStored("trenches.hederaTrades", "[]");
  const hederaOwn = useMemo(() => JSON.parse(hederaRaw) as Fill[], [hederaRaw]);
  const noteHedera = (f: Fill) => setHederaRaw(raw => JSON.stringify([f, ...(JSON.parse(raw) as Fill[]).filter(t => t.hash !== f.hash)].slice(0, 50)));
  const feeOf = (p: Pool) => Math.round(Number(p.name.match(/([\d.]+)%/)?.[1] ?? 0.3) * 10_000);
  const hederaReady = () => {
    if (!wallet.account) return void (setHederaStatus("Log in first."), connect().catch(() => {}));
    if (!hederaAcct.value?.account) return void setHederaStatus("Your Hedera account is still opening. Try again in a few seconds.");
    return wallet.account;
  };
  const buyHedera = (p: Pool) => {
    const me = hederaReady();
    if (!me) return;
    setHederaStatus(`Buying ${p.base.symbol} with ${hbarSize} HBAR…`);
    hederaBuy(me, p.base.address, feeOf(p), Number(hbarSize), setHederaStatus)
      .then(r => {
        const got = Number(r.expected) / 10 ** p.base.decimals;
        const usd = Number(hbarSize) * (hederaAcct.value?.hbarUsd ?? 0);
        noteHedera({ hash: r.hash, kind: "buy", usd, baseAmount: got, priceUsd: got ? usd / got : p.priceUsd, from: me, at: new Date().toISOString(), pool: p.address });
        finishHedera(`Bought ${p.base.symbol}.`, r.hash);
      })
      .catch(hederaErr);
  };
  const sellHedera = (p: Pool, pct: number) => {
    const me = hederaReady();
    if (!me) return;
    const held = BigInt(hederaAcct.value?.tokens.find(t => t.tokenId === p.base.address)?.balance ?? "0");
    if (held === 0n) return void setHederaStatus(`You hold no ${p.base.symbol}.`);
    setHederaStatus(`Selling ${pct}% of ${p.base.symbol}…`);
    hederaSell(me, p.base.address, feeOf(p), (held * BigInt(pct)) / 100n, setHederaStatus)
      .then(r => {
        const sold = Number((held * BigInt(pct)) / 100n) / 10 ** p.base.decimals;
        const usd = (Number(r.expected) / 1e8) * (hederaAcct.value?.hbarUsd ?? 0);
        const sale: Fill = { hash: r.hash, kind: "sell", usd, baseAmount: sold, priceUsd: sold ? usd / sold : p.priceUsd, from: me, at: new Date().toISOString(), pool: p.address };
        const before = hederaOwn.filter(t => t.pool === p.address && t.hash !== r.hash);
        const fills = walletFills([sale, ...before], p.base.address, p.base.symbol, p.base.decimals);
        noteHedera(sale);
        finishHedera(`Sold ${pct}% of ${p.base.symbol}.`, r.hash);
        showPop(pnlPop(fills[0]!, fills));
      })
      .catch(hederaErr);
  };
  const [chains, setChains] = useState(false);
  useState(() => {
    const m = new URLSearchParams(location.search).get("markets");
    if (m && (LISTS as readonly string[]).includes(m)) localStorage.setItem("trenches.list", m);
  });
  const [listRaw, setList] = useStored("trenches.list", "trending");
  const list = (LISTS.includes(listRaw as List) ? listRaw : "trending") as List;
  const [size, setSize] = useStored("trenches.quickBuy", "0.001");
  const [sellPctRaw, setSellPct] = useStored("trenches.sellPct", "50");
  const sellPct = Number(sellPctRaw) || 50;
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [baseFiltersRaw, setBaseFiltersRaw] = useStored("trenches.filters", JSON.stringify(DEFAULT_FILTERS));
  const [hederaFiltersRaw, setHederaFiltersRaw] = useStored("trenches.filters.hedera", JSON.stringify(HEDERA_FILTERS));
  const filtersRaw = onHedera ? hederaFiltersRaw : baseFiltersRaw;
  const setFiltersRaw = onHedera ? setHederaFiltersRaw : setBaseFiltersRaw;
  const filters = useMemo<Filters>(() => {
    try {
      return { ...(onHedera ? HEDERA_FILTERS : DEFAULT_FILTERS), ...JSON.parse(filtersRaw) };
    } catch {
      return onHedera ? HEDERA_FILTERS : DEFAULT_FILTERS;
    }
  }, [filtersRaw, onHedera]);
  const setFilters = (f: Filters) => setFiltersRaw(JSON.stringify(f));
  const [sortRaw, setSortRaw] = useStored("trenches.sort", "null");
  const sort = useMemo<Sort>(() => {
    try {
      return JSON.parse(sortRaw) as Sort;
    } catch {
      return null;
    }
  }, [sortRaw]);
  const shownSort = sort ?? (search ? null : listSort(list));
  const next = <T,>(all: readonly T[], v: T) => all[(all.indexOf(v) + 1) % all.length]!;
  const [cursor, setCursor] = useState(0);
  const [finder, setFinder] = useState(() => new URLSearchParams(location.search).has("markets"));

  const [help, setHelp] = useState(false);
  const [themes, setThemes] = useState(false);
  const [modal, setModal] = useState<"settings" | "spend" | "profile" | "agent" | "move">();
  const [status, setStatusRaw] = useState<Status>();
  const [ownLogs, setLogs] = useState<LogLine[]>([]);
  const { log: agentLog } = useConnections();
  const logs = useMemo(() => mergeLogs(ownLogs, agentLog), [ownLogs, agentLog]);
  const [panelRaw, setPanel] = useStored("trenches.panel", "t");
  useEffect(() => {
    const url = new URL(location.href);
    if (!url.searchParams.has("agents")) return;
    setPanel("a");
    url.searchParams.delete("agents");
    history.replaceState(null, "", url);
  }, []);
  const panel = (PANELS.some(([k]) => k === panelRaw) ? panelRaw : "t") as PanelId;
  const setStatus = (s: Status) => (setStatusRaw(s), setLogs(l => [...l.slice(-199), { ...s, ...(s.hash && !s.chain ? { chain: walletChain().id } : {}), at: Date.now() }]));
  const [refresh, setRefresh] = useState(0);
  pushStatus = setStatus;
  const blocked = useWallet().loginBlocked;
  useEffect(() => {
    if (blocked) setStatus({ tone: "bad", text: LOGIN_BLOCKED });
  }, [blocked]);

  useEffect(() => {
    const id = setTimeout(() => setSearch(query.trim()), 350);
    return () => clearTimeout(id);
  }, [query]);

  const params = () => new URLSearchParams(location.search);
  const viewOf = (p: URLSearchParams): View => (p.has("pnl") ? "pnl" : p.has("docs") ? "docs" : p.has("leaderboard") || p.has("agent") ? "board" : "trade");
  const [view, setView] = useState(() => viewOf(params()));
  const board = view === "board";
  const [agentId, setAgentId] = useState(() => params().get("agent"));
  const agents = useBoard(board);
  const agent = agents.rows.find(r => r.id === agentId);
  const show = (next: View, id: string | null = null) => {
    setView(next);
    setAgentId(id);
    const url = new URL(location.href);
    url.searchParams.delete("leaderboard");
    url.searchParams.delete("agent");
    url.searchParams.delete("pnl");
    url.searchParams.delete("docs");
    url.searchParams.delete("prompt");
    if (id) url.searchParams.set("agent", id);
    else if (next !== "trade") url.searchParams.set(next === "board" ? "leaderboard" : next, "");
    history.pushState(null, "", url);
  };

  const open = (address: string | null) => {
    setPoolAddress(address);
    setTokenAddress(null);
    const url = new URL(location.href);
    url.searchParams.delete("token");
    if (address) url.searchParams.set("pool", address);
    else url.searchParams.delete("pool");
    history.pushState(null, "", url);
  };
  const openToken = (p: Pool) => {
    const token = p.base.address.toLowerCase();
    setSeed(p);
    setTokenAddress(token);
    setPoolAddress(null);
    const url = new URL(location.href);
    url.searchParams.delete("pool");
    url.searchParams.set("token", token);
    history.pushState(null, "", url);
  };
  useEffect(() => {
    const onPop = () => {
      setTokenAddress(params().get("token"));
      setPoolAddress(params().get("token") ? null : params().get("pool"));
      setView(viewOf(params()));
      setAgentId(params().get("agent"));
      setFinder(params().has("markets"));
    };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const url = new URL(location.href);
    if (finder && !tokenAddress && !poolAddress) url.searchParams.set("markets", list);
    else url.searchParams.delete("markets");
    if (url.href !== location.href) history.replaceState(history.state, "", url);
  }, [finder, list, tokenAddress, poolAddress]);

  const markets = usePoll(
    async () =>
      view !== "trade" ? ([] as Pool[]) : search ? searchPools(search) : (await Promise.all(sources(list).map(s => (s === "new" ? newPools() : s === "top" ? topPools() : trendingPools())))).flat(),
    [list, search, view === "trade", onHedera],
    search ? 30_000 : 15_000,
  );
  const pools = useMemo(() => sortPools(search ? (markets.value ?? []) : rank(markets.value ?? [], list, filters), sort), [markets.value, list, search, filters, sort]);
  useEffect(() => setCursor(0), [list, search, filtersRaw, sortRaw]);
  const highlighted = pools[cursor];
  useEffect(() => {
    if (highlighted) document.querySelector(`[data-pool="${highlighted.address}"]`)?.scrollIntoView({ block: "nearest" });
  }, [highlighted?.address]);

  const fetched = usePoll(
    () => (tokenAddress ? tokenPool(tokenAddress) : poolAddress ? poolByAddress(poolAddress) : Promise.resolve(undefined)),
    [poolAddress, tokenAddress, onHedera],
    15_000,
  );
  const known = tokenAddress
    ? (fetched.value ?? (seed?.base.address.toLowerCase() === tokenAddress ? seed : undefined))
    : poolAddress
      ? (fetched.value ?? (seed?.address === poolAddress ? seed : undefined))
      : undefined;
  const live = useLive(view === "trade" && !onHedera ? known : undefined);
  const pool = useMemo(() => {
    const last = live.on ? live.swaps.at(-1) : undefined;
    const price = (last?.price ?? 0) * live.quoteUsd;
    if (!known || !last || !price) return known;
    const since = Date.now() / 1000 - 300;
    const before = live.swaps.findLast(s => s.ts < since) ?? live.swaps[0]!;
    return {
      ...known,
      priceUsd: price,
      marketCap: known.priceUsd ? (known.marketCap * price) / known.priceUsd : known.marketCap,
      change: { ...known.change, m5: (last.price / before.price - 1) * 100 },
      txns: "poolCount" in known && (known as TokenPool).poolCount > 1 ? known.txns : { ...known.txns, m5: { ...known.txns.m5, ...countSince(live.swaps, since) } },
    };
  }, [known, live]);
  const counts = useMemo((): Counts => {
    const now = Date.now() / 1000;
    return live.on ? { "1m": countSince(live.swaps, now - 60), "15m": countSince(live.swaps, now - 900) } : {};
  }, [known, live]);
  const tape = usePoll(() => (pool && view === "trade" ? ((pool as TokenPool).top?.length > 1 ? tokenTrades((pool as TokenPool).top, pool.base.address.toLowerCase()) : poolTrades(pool.address, pool.base.address)) : Promise.resolve([] as Fill[])), [pool?.address, view === "trade"], 5_000);
  const ledger = useTrades();
  const own = useMemo(() => {
    if (!pool) return [];
    const traded = ledger.filter(t => t.account === wallet.account?.toLowerCase() && t.token === tradedCoin(pool).address.toLowerCase()).sort((a, b) => a.ts - b.ts);
    return isEthPool(pool) ? traded.map(fromEthSide) : traded;
  }, [ledger, wallet.account, pool?.address]);
  const trades = useMemo(() => {
    const mineHere = onHedera ? hederaOwn.filter(t => t.pool === pool?.address) : [];
    const seen = new Set([...own.map(t => t.hash), ...mineHere.map(t => t.hash)]);
    const listed = (tape.value ?? []).filter(t => !seen.has(t.hash));
    for (const t of listed) seen.add(t.hash);
    const fresh = live.swaps.filter(s => !seen.has(s.hash)).slice(-SHOWN).reverse().map(s => liveFill(s, live.quoteUsd));
    return [...mineHere.map(t => ({ ...t, pool: undefined })), ...own.map(ownFill), ...[...fresh, ...listed].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, SHOWN)].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  }, [own, tape.value, live, hederaOwn, onHedera, pool?.address]);
  const me = onHedera ? (hederaAcct.value?.evm ?? undefined) : wallet.account;
  const mine = me ? trades.filter(t => t.from.toLowerCase() === me.toLowerCase()) : [];
  const { hedera: agentTrades } = useConnections();
  const marked = useMemo(() => {
    if (!onHedera) return own;
    const token = pool?.base.address ?? SAUCE;
    const symbol = pool?.base.symbol ?? "SAUCE";
    const decimals = pool?.base.decimals ?? 6;
    return [...walletFills(pool ? mine : [], token, symbol, decimals), ...agentFills(agentTrades, token, decimals, hederaAcct.value?.hbarUsd ?? 0)];
  }, [onHedera, own, pool?.address, trades, me, agentTrades, hederaAcct.value?.hbarUsd]);
  const balances = useBalances(onHedera ? undefined : wallet.account, onHedera ? undefined : pool?.base.address, refresh);
  const sellAmount = (p: number) => (balances ? (balances.token * BigInt(p)) / 100n : 0n);
  const done = () => setRefresh(r => r + 1);
  const [proposal, clearProposal, startProposal] = useProposal();
  const proposalChain = evmById(proposal?.chain)?.key ?? "base";
  if (proposal && networkRaw !== proposalChain) setNetwork(proposalChain);
  const review = (p: Pending) => {
    if (view !== "trade") show("trade");
    open(p.pool);
    startProposal(pendingLink(p));
  };

  const act = (k: string): boolean | void => {
    if (k === "C") return void setChains(true);
    if (onHedera && view === "trade") {
      const target = pool ?? (finder ? highlighted : undefined);
      if (k === "b") return void (target && buyHedera(target));
      if (k === "s") return void (pool && sellHedera(pool, sellPct));
      if (k === "x") return void (pool && sellHedera(pool, 100));
      if (k === "[" || k === "]") return void setHbarSize(String(Math.min(25, Math.max(1, Number(hbarSize) + (k === "]" ? 1 : -1)))));
    }
    if (k === "/") document.getElementById(NAV_SEARCH)?.focus();
    else if (k === "?") setHelp(true);
    else if (k === "T") setThemes(true);
    else if (k === "S") setModal("settings");
    else if (k === "M") wallet.account ? setModal("move") : connect().catch(e => setStatus({ tone: "bad", text: (e as Error).message }));
    else if (k === "P" && SpendModal) setModal("spend");
    else if (k === "W") wallet.account ? disconnect() : connect().catch(e => setStatus({ tone: "bad", text: (e as Error).message }));
    else if (k === "L") show(view === "pnl" ? "trade" : "pnl");
    else if (k === "D") show(view === "docs" ? "trade" : "docs");
    else if (k === "B") show(board ? "trade" : "board");
    else if (k === "A") {
      if (view !== "trade") show("trade");
      setPanel("a");
      setFinder(false);
    } else if (view === "pnl" || view === "docs") return false;
    else if (board && k === "Escape") show(agentId ? "board" : "trade");
    else if (board && !"fkn".includes(k)) return false;
    else if (k === "f" || k === "k" || k === "n") {
      if (board) show("trade");
      if (pool) open(null);
      setFinder(true);
      if (k === "n") setList("new");
      else setList("top");
      if (k === "f") setTimeout(() => document.getElementById("trenches-find")?.focus(), 0);
    } else if (k === "p" && pool) setPoolsMenu(m => !m);
    else if (k === "[") setSize(stepSize(size, -1));
    else if (k === "]") setSize(stepSize(size, 1));
    else if (k === "(") setSellPct(String(stepPct(sellPct, -1)));
    else if (k === ")") setSellPct(String(stepPct(sellPct, 1)));
    else if (k === "a" || k === "t" || k === "c" || k === "o" || k === "l") (setPanel(k), setFinder(false));
    else if (k === "Escape" && pool) open(null);
    else if (k === "Escape" && finder) setFinder(false);
    else if (k === "Tab" && finder && !pool) setList(next(LISTS, list));
    else if (k === "1" && finder && !pool) setFilters({ ...filters, minLiquidity: next(LIQUIDITY, filters.minLiquidity as (typeof LIQUIDITY)[number]) });
    else if (k === "2" && finder && !pool) setFilters({ ...filters, maxAge: next(AGES, filters.maxAge) });
    else if (k === "3" && finder && !pool) setFilters({ ...filters, pair: next(PAIRS, filters.pair) });
    else if (k === "4" && finder && !pool) setFilters({ ...filters, hideMajors: !filters.hideMajors });
    else if ((k === "ArrowDown" || k === "j") && finder && !pool) setCursor(c => Math.min(pools.length - 1, c + 1));
    else if (k === "ArrowUp" && finder && !pool) setCursor(c => Math.max(0, c - 1));
    else if (k === "Enter" && finder && !pool && highlighted) openToken(highlighted);
    else if (k === "b") {
      const target = pool ?? (finder ? highlighted : undefined);
      if (target) trade(target, "buy", isEthPool(target) ? costOfEth(target, size) : parseEther(size || "0"), wallet.account, done);
    } else if (k === "s" && pool) trade(pool, "sell", isEthPool(pool) ? parseEther(size || "0") : sellAmount(sellPct), wallet.account, done);
    else if (k === "x" && pool && !isEthPool(pool)) trade(pool, "sell", sellAmount(100), wallet.account, done);
    else return false;
  };
  useKeys(e => act(e.key), [pool, pools, highlighted, size, sellPct, balances, wallet.account, list, finder, panel, view, agentId, filtersRaw, onHedera, hbarSize]);

  const tabs = <PanelKeys panel={panel} act={act} />;

  return (
    <main className="flex h-screen flex-col gap-4 bg-background p-3 font-mono text-[14px] leading-6 sm:p-5">
      <Header
        onHelp={() => setHelp(true)}
        onProfile={() => setModal("profile")}
        onAgent={() => setModal("agent")}
        onPending={review}
        onOpenPool={p => {
          if (view !== "trade") show("trade");
          setFinder(false);
          openToken(p);
        }}
        view={view}
        act={act}
        onHedera={onHedera}
      />
      {view === "pnl" ? (
        <Pnl onBack={() => show("trade")} />
      ) : view === "docs" ? (
        <Docs act={act} onBack={() => show("trade")} />
      ) : board ? (
        agentId ? (
          <AgentBox agent={agent} network={agents.network} />
        ) : (
          <BoardBox board={agents} onOpen={id => show("board", id)} onCoin={p => (show("trade"), openToken(p))} onPending={review} />
        )
      ) : (
        <div className="-mt-3 flex min-h-0 flex-1 flex-col gap-4 overflow-auto pt-3">
          <div className="grid shrink-0 gap-4 lg:grid-cols-2">
            {onHedera ? (
              <HederaWallet acct={hederaAcct} wallet={wallet.account} pool={pool && { tokenId: pool.base.address, symbol: pool.base.symbol, decimals: pool.base.decimals, priceUsd: pool.priceUsd }} status={hederaStatus} hash={hederaDone?.text === hederaStatus ? hederaDone?.hash : undefined} />
            ) : (
              <WalletBox pool={pool} mine={mine} refresh={refresh} status={status} />
            )}
            {pool ? (
              <PoolBox pool={pool} counts={counts} menu={poolsMenu} onMenu={setPoolsMenu} onPick={p => (setPoolsMenu(false), setSeed(p), open(p.address))} onAll={() => (setPoolsMenu(false), openToken(pool))} />
            ) : poolAddress || tokenAddress ? (
              <Box title="Pool">
                <p className="px-2 py-1 text-muted-foreground">{fetched.error ?? "loading pool…"}</p>
              </Box>
            ) : (
              <EmptyPool act={act} />
            )}
          </div>
          {finder && !pool ? (
            <MarketsBox
              list={list}
              onList={setList}
              act={act}
              query={query}
              onQuery={setQuery}
              pools={pools}
              loading={!markets.value && !markets.error}
              error={markets.error}
              cursor={cursor}
              filters={filters}
              sort={shownSort}
              onFilters={setFilters}
              onSort={key => setSortRaw(JSON.stringify(nextSort(shownSort, key)))}
              onOpen={openToken}
            />
          ) : panel === "a" ? (
            <Agents coin={pool && { pool: pool.address, symbol: pool.base.symbol }} mine={marked} logs={logs} wallet={wallet.account} right={tabs} onLogs={() => act("l")} onPending={review} />
          ) : panel === "l" ? (
            <LogsBox logs={logs} right={tabs} />
          ) : !pool ? (
            <EmptyTrades act={act} right={tabs} />
          ) : panel === "c" ? (
            <ChartBox pool={pool} mine={marked} live={live} right={tabs} />
          ) : panel === "o" ? (
            <TradesBox pool={pool} trades={mine} me={me} title={`Orders (${mine.length})`} right={tabs} empty={me ? "no orders from your wallet in this pool yet" : "connect a wallet to see your orders"} />
          ) : (
            <TradesBox pool={pool} trades={trades} me={me} right={tabs} />
          )}
        </div>
      )}
      {view === "pnl" || view === "docs" ? null : <KeyBar unit={onHedera ? "HBAR" : "ETH"} inPool={!!pool} ethPaid={!onHedera && pool && isEthPool(pool) ? pool.quote.symbol : undefined} board={board} size={onHedera ? hbarSize : size} sellPct={sellPct} act={act} />}
      <ShortcutsOverlay rows={shortcutRows} open={help} onClose={() => setHelp(false)} />
      {modal === "settings" ? <SettingsModal size={size} sellPct={sellPct} onSize={setSize} onSellPct={setSellPct} onClose={() => setModal(undefined)} /> : null}
      {modal === "agent" ? <AgentModal onCoin={p => (setModal(undefined), show("trade"), openToken(p))} onPending={p => (setModal(undefined), review(p))} onAgents={() => (setModal(undefined), act("A"))} onClose={() => setModal(undefined)} /> : null}
      {modal === "move" && wallet.account ? (
        <MoveModal
          network={onHedera ? "hedera" : evmKey}
          account={wallet.account}
          open={pool && !onHedera ? [pool.base.address, pool.quote.address] : []}
          onStatus={(tone, text, hash) => (onHedera ? (hash ? finishHedera(text, hash) : setHederaStatus(text)) : setStatus({ tone, text, hash }))}
          onDone={done}
          onClose={() => setModal(undefined)}
        />
      ) : null}
      {modal === "profile" ? <ProfileModal onAgents={() => (setModal(undefined), act("A"))} onClose={() => setModal(undefined)} /> : null}
      {chains ? <ChainPicker current={onHedera ? "hedera" : evmKey} onClose={() => setChains(false)} onPick={c => (c !== networkRaw && (open(null), setFinder(true)), setNetwork(c), setChains(false))} /> : null}
      {hederaId && !modal ? <HederaModal key={hederaId} id={hederaId} onClose={() => (clearHederaId(), setHederaId(null))} /> : null}
      {proposal && !modal ? (
        <ProposalModal
          key={proposal.id ?? proposal.at}
          proposal={proposal}
          pool={pool?.address === proposal.pool ? pool : undefined}
          error={fetched.error}
          account={wallet.account}
          balances={balances}
          onConnect={() => connect().catch(e => setStatus({ tone: "bad", text: (e as Error).message }))}
          onClose={clearProposal}
          onApprove={(p, amount) => trade(p, proposal.side, amount, wallet.account, done, proposal.id)}
        />
      ) : null}
      {modal === "spend" && SpendModal ? (
        <Suspense fallback={null}>
          <SpendModal onClose={() => setModal(undefined)} />
        </Suspense>
      ) : null}
      <ThemeMenu open={themes} onClose={() => setThemes(false)} />
      <Pops />
    </main>
  );
};
