import { useEffect, useState, type ReactNode } from "react";
import type { HederaAccount, HederaPool, HederaTrade } from "../../worker/hedera";
import { priceText } from "./market";
import { meApi } from "./sync";
import { Action, Box, Field, INPUT, Key, Modal, TokenIcon, usePoll } from "./ui";

const MAX = 25;
const cols = "grid grid-cols-[1.5rem_minmax(9rem,1.4fr)_7rem_8rem_5rem_7rem] items-center gap-3";
const hbar = (n: number) => `${n.toLocaleString(undefined, { maximumFractionDigits: 0 })} HBAR`;

const loadPools = async () => {
  const res = await fetch("/api/hedera/pools");
  const body = await res.json();
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `pools ${res.status}`);
  return body as HederaPool[];
};

export const HederaMarkets = ({ onPick, onBuy, picked, right }: { onPick: (p: HederaPool) => void; onBuy: (p: HederaPool) => void; picked?: string; right?: ReactNode }) => {
  const pools = usePoll(loadPools, [], 30_000);
  const [cursor, setCursor] = useState(0);
  useEffect(() => {
    const i = (pools.value ?? []).findIndex(p => p.tokenId === picked);
    if (i >= 0) setCursor(i);
  }, [pools.value, picked]);
  const list = pools.value ?? [];
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || document.querySelector("[role=dialog]")) return;
      if (e.key === "ArrowDown" || e.key === "j") (e.preventDefault(), setCursor(c => Math.min(list.length - 1, c + 1)));
      else if (e.key === "ArrowUp") (e.preventDefault(), setCursor(c => Math.max(0, c - 1)));
      else if (e.key === "Enter" && list[cursor]) (e.preventDefault(), onPick(list[cursor]!));
      else if (e.key === "b" && list[cursor]) (e.preventDefault(), onBuy(list[cursor]!));
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [list, cursor]);

  return (
    <Box title="SaucerSwap on Hedera testnet" right={right} className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="min-w-[720px] tabular-nums">
          <div className={`${cols} sticky top-0 z-10 bg-background text-sky-400`}>
            <span />
            <span>token</span>
            <span>price</span>
            <span>HBAR in pool</span>
            <span>fee</span>
            <span />
          </div>
          {pools.error ? <p className="pt-4 text-center text-bad">{pools.error}</p> : null}
          {!pools.value && !pools.error ? <p className="pt-4 text-center text-muted-foreground italic">loading pools</p> : null}
          {list.map((p, i) => (
            <div key={p.tokenId} onMouseEnter={() => setCursor(i)} onClick={() => onPick(p)} className={`${cols} cursor-pointer ${i === cursor ? "bg-brand/15" : ""}`}>
              <span className="text-brand">{p.tokenId === picked ? "›" : ""}</span>
              <span className="fade-x flex min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap">
                <TokenIcon token={{ symbol: p.symbol, address: p.tokenId }} />
                <span className="text-foreground">{p.symbol}</span>
                <span className="text-muted-foreground">{p.name}</span>
              </span>
              <span>{priceText(p.priceUsd)}</span>
              <span>{hbar(p.hbarDepth)}</span>
              <span className="text-muted-foreground">{p.fee / 10_000}%</span>
              <button type="button" onClick={e => (e.stopPropagation(), onBuy(p))} className="text-left text-good hover:text-foreground">buy</button>
            </div>
          ))}
        </div>
      </div>
    </Box>
  );
};

export const NetworkKey = ({ hedera, onClick }: { hedera: boolean; onClick: () => void }) => (
  <Key k="C" onClick={onClick}>
    {hedera ? "Hedera testnet" : "Base"}
  </Key>
);

const HASHSCAN = "https://hashscan.io/testnet";
const loadTrades = () => meApi<HederaTrade[]>("/hedera").catch(() => [] as HederaTrade[]);

export const useHederaTrades = () => usePoll(loadTrades, [], 10_000);

export const buyHederaNow = (tokenId: string, hbar: number) => meApi<{ id: string }>("/hedera/buy", { method: "POST", body: JSON.stringify({ tokenId, hbar }) });

const loadAccount = async () => {
  const res = await fetch("/api/hedera/account");
  const body = await res.json();
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `account ${res.status}`);
  return body as HederaAccount;
};

const dollars = (n: number) => `$${n.toLocaleString(undefined, { maximumFractionDigits: n < 1 ? 4 : 2 })}`;
const amountText = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 4 });

export const HederaWallet = ({ pool, trades, status }: { pool?: HederaPool; trades: HederaTrade[]; status?: string }) => {
  const acct = usePoll(loadAccount, [trades.length], 15_000);
  const a = acct.value;
  const held = pool && a ? a.tokens.find(t => t.tokenId === pool.tokenId) : undefined;
  const amount = held && pool ? Number(held.balance) / 10 ** pool.decimals : 0;
  const hbarUsd = a ? a.hbar * a.hbarUsd : 0;
  const tokenUsd = pool ? amount * pool.priceUsd : 0;
  const done = trades.filter(t => t.status === "done");
  return (
    <Box title={<span>[W] Wallet</span>} right={<span><span className="text-muted-foreground">Portfolio</span> {dollars(hbarUsd + tokenUsd)}</span>}>
      <Field label="Account" fade>
        {a?.account ? (
          <a href={`${HASHSCAN}/account/${a.account}`} target="_blank" rel="noreferrer" className="text-sky-400 hover:underline">
            {a.account}
            {a.evm ? <span className="ml-3 text-muted-foreground">{a.evm}</span> : null}
          </a>
        ) : acct.error ? (
          <span className="text-bad">{acct.error}</span>
        ) : a ? (
          <span className="text-muted-foreground">agent account not set up (HEDERA_AGENT_ID)</span>
        ) : (
          <span className="text-muted-foreground italic">loading</span>
        )}
      </Field>
      <div className="grid gap-x-6 sm:grid-cols-2">
        <div className="grid grid-cols-[7.5rem_1fr_auto] gap-2"><span className="text-brand">HBAR</span><span className="text-right">{a ? amountText(a.hbar) : "-"}</span><span className="text-muted-foreground">{dollars(hbarUsd)}</span></div>
        {pool ? <div className="grid grid-cols-[7.5rem_1fr_auto] gap-2"><span className="text-brand">{pool.symbol}</span><span className="text-right">{amountText(amount)}</span><span className="text-muted-foreground">{dollars(tokenUsd)}</span></div> : <span />}
        <div className="grid grid-cols-[7.5rem_1fr_auto] gap-2"><span className="text-brand">Trades</span><span className="text-right">{done.length}</span><span className="text-muted-foreground">of {trades.length}</span></div>
        <div className="grid grid-cols-[7.5rem_1fr_auto] gap-2"><span className="text-brand">Spent</span><span className="text-right">{hbar(done.reduce((n, t) => n + t.hbar, 0))}</span><span /></div>
      </div>
      <Field label="Status" fade>{status ?? "Ready."}</Field>
    </Box>
  );
};

export const HederaTokenBox = ({ pool, trades }: { pool?: HederaPool; trades: HederaTrade[] }) => {
  if (!pool)
    return (
      <Box title="Token">
        <p className="px-2 py-1 text-muted-foreground">Pick a SaucerSwap token below to see it here.</p>
      </Box>
    );
  const mine = trades.filter(t => t.tokenId === pool.tokenId && t.status === "done");
  return (
    <Box title={<span className="flex items-center gap-2"><TokenIcon token={{ symbol: pool.symbol, address: pool.tokenId }} /><span>{pool.symbol}</span><span className="text-muted-foreground">{pool.name}</span></span>} right={<span className="text-muted-foreground">SaucerSwap v2</span>}>
      <Field label="Token">
        <a href={`${HASHSCAN}/token/${pool.tokenId}`} target="_blank" rel="noreferrer" className="text-sky-400 hover:underline">{pool.tokenId}</a>
      </Field>
      <Field label="Price">{priceText(pool.priceUsd)}</Field>
      <Field label="HBAR in pool">{hbar(pool.hbarDepth)}</Field>
      <Field label="Fee">{pool.fee / 10_000}%</Field>
      <Field label="Your buys">{mine.length ? `${mine.length}, ${hbar(mine.reduce((n, t) => n + t.hbar, 0))}` : "none yet"}</Field>
    </Box>
  );
};

const when = (at: number) => new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const state = (t: HederaTrade) => t.status ?? (t.answer === "rejected" ? "rejected" : t.answer === "approved" ? "running" : "waiting");

export const HederaTrades = ({ trades, title, empty, right }: { trades: HederaTrade[]; title: string; empty: string; right?: ReactNode }) => {
  const rows = "grid grid-cols-[9rem_6rem_7rem_6rem_minmax(0,1fr)] gap-3";
  return (
    <Box title={`${title} (${trades.length})`} right={right} className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-auto tabular-nums">
        {trades.length === 0 ? <p className="pt-4 text-center text-muted-foreground italic">{empty}</p> : (
          <div className="min-w-[640px]">
            <div className={`${rows} sticky top-0 bg-background text-sky-400`}><span>time</span><span>token</span><span>spent</span><span>status</span><span>by</span></div>
            {trades.map(t => (
              <div key={t.id} className={rows}>
                <span className="text-muted-foreground">{when(t.at)}</span>
                <span>{t.symbol}</span>
                <span>{hbar(t.hbar)}</span>
                <span className={state(t) === "done" ? "text-good" : state(t) === "failed" || state(t) === "rejected" ? "text-bad" : "text-muted-foreground"}>
                  {t.txId ? <a href={`${HASHSCAN}/transaction/${t.txId}`} target="_blank" rel="noreferrer" className="hover:underline">{state(t)}</a> : state(t)}
                </span>
                <span className="fade-x overflow-hidden whitespace-nowrap text-muted-foreground">{t.app}{t.reason ? `: ${t.reason}` : ""}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </Box>
  );
};

export const HederaChart = ({ pool, right }: { pool: HederaPool; right?: ReactNode }) => (
  <Box title={`Chart ${pool.symbol}`} right={right} className="flex min-h-0 flex-1 flex-col">
    <p className="pt-4 text-center text-muted-foreground">SaucerSwap testnet has no price history. {pool.symbol} is at {priceText(pool.priceUsd)} with {hbar(pool.hbarDepth)} in the pool.</p>
  </Box>
);

export const HederaKeyBar = ({ pool, hbar: size, act, onBuy }: { pool?: HederaPool; hbar: string; act: (k: string) => void; onBuy: () => void }) => (
  <footer className="flex items-center gap-5 border border-brand/70 px-3 py-2">
    <div className="fade-x flex min-w-0 flex-1 gap-5 overflow-x-auto">
      {pool ? <Key k="b" onClick={onBuy} color="text-good">buy {pool.symbol} with {size} HBAR</Key> : <Key k="Enter" onClick={() => act("Enter")}>pick</Key>}
      {pool ? <Key k="Esc" onClick={() => act("Escape")}>back</Key> : null}
      <button type="button" onClick={() => act("]")} className="whitespace-nowrap hover:text-foreground"><span className="text-brand">[ ]</span><span className="ml-1.5">size</span></button>
      <Key k="f" onClick={() => act("f")}>tokens</Key>
      <Key k="C" onClick={() => act("C")}>chain</Key>
      <Key k="?" onClick={() => act("?")}>help</Key>
      <Key k="D" onClick={() => act("D")}>docs</Key>
    </div>
  </footer>
);
