import type { ReactNode } from "react";
import type { HederaAccount, HederaTrade } from "../../worker/hedera";
import { meApi } from "./sync";
import { Box, Field, usePoll } from "./ui";

const MAX = 25;
const hbar = (n: number) => `${n.toLocaleString(undefined, { maximumFractionDigits: 0 })} HBAR`;

const HASHSCAN = "https://hashscan.io/testnet";
const loadTrades = () => meApi<HederaTrade[]>("/hedera").catch(() => [] as HederaTrade[]);

export const useHederaTrades = () => usePoll(loadTrades, [], 10_000);

export const sellHederaNow = (tokenId: string, pct: number) => meApi<{ id: string }>("/hedera/sell", { method: "POST", body: JSON.stringify({ tokenId, pct }) });

export const buyHederaNow = (tokenId: string, hbar: number) => meApi<{ id: string }>("/hedera/buy", { method: "POST", body: JSON.stringify({ tokenId, hbar }) });

const loadAccount = async (wallet?: string) => {
  const res = await fetch(`/api/hedera/account${wallet ? `?id=${wallet}` : ""}`);
  const body = await res.json();
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `account ${res.status}`);
  return body as HederaAccount;
};

const dollars = (n: number) => `$${n.toLocaleString(undefined, { maximumFractionDigits: n < 1 ? 4 : 2 })}`;
const amountText = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 4 });

export type HeldToken = { tokenId: string; symbol: string; decimals: number; priceUsd: number };

export const useHederaAccount = (on: boolean, wallet: string | undefined, refresh: unknown) => usePoll(() => (on ? loadAccount(wallet) : Promise.resolve(undefined)), [on, wallet, refresh], 15_000);

export const HederaWallet = ({ pool, trades, status, acct }: { pool?: HeldToken; trades: HederaTrade[]; status?: string; acct: { value?: HederaAccount; error?: string } }) => {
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
        ) : a?.missing ? (
          <span>
            {a.evm} <span className="text-muted-foreground">not on Hedera testnet yet, send it HBAR from </span>
            <a href="https://portal.hedera.com/faucet" target="_blank" rel="noreferrer" className="text-sky-400 hover:underline">the faucet</a>
          </span>
        ) : acct.error ? (
          <span className="text-bad">{acct.error}</span>
        ) : a ? (
          <span className="text-muted-foreground">log in to see your wallet on Hedera</span>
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

