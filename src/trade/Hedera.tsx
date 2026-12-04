import { useEffect, useState } from "react";
import type { HederaAccount } from "../../worker/hedera";
import { explorer, explorerName } from "./market";
import { meApi } from "./sync";
import { Box, Field, usePoll } from "./ui";


const HASHSCAN = "https://hashscan.io/testnet";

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

type StarterState = { status: string | null; txId: string | null; error: string | null; hbar: number } | null;

const useStarter = (missing: boolean, wallet: string | undefined) => {
  const [starter, setStarter] = useState<StarterState>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (!missing || !wallet) return;
    let stopped = false;
    const ask = () =>
      meApi<StarterState>("/hedera/starter", { method: "POST", body: JSON.stringify({ address: wallet }) })
        .then(s => !stopped && (setStarter(s), setError(undefined)))
        .catch(e => !stopped && setError((e as Error).message));
    ask();
    const id = setInterval(() => meApi<StarterState>("/hedera/starter").then(s => !stopped && setStarter(s)).catch(() => {}), 4_000);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [missing, wallet]);
  return { starter, error };
};

const Faucet = () => (
  <a href="https://portal.hedera.com/faucet" target="_blank" rel="noreferrer" className="text-sky-400 hover:underline">
    faucet
  </a>
);

export const HederaWallet = ({ pool, status, hash, acct, wallet }: { pool?: HeldToken; status?: string; hash?: string; acct: { value?: HederaAccount; error?: string }; wallet?: string }) => {
  const a = acct.value;
  const missing = !!a?.missing;
  const { starter, error } = useStarter(missing, wallet);
  const held = pool && a ? a.tokens.find(t => t.tokenId === pool.tokenId) : undefined;
  const amount = held && pool ? Number(held.balance) / 10 ** pool.decimals : 0;
  const hbarUsd = a ? a.hbar * a.hbarUsd : 0;
  const tokenUsd = pool ? amount * pool.priceUsd : 0;
  const setup = !missing
    ? undefined
    : error
      ? <span><span className="text-bad">{error}</span> <span className="text-muted-foreground">or use the</span> <Faucet /></span>
      : starter?.status === "failed"
        ? <span><span className="text-bad">Could not send starter HBAR.</span> <span className="text-muted-foreground">Reload to try again, or use the</span> <Faucet /></span>
        : starter?.status === "sent"
          ? <span className="text-muted-foreground">Sent {starter.hbar} HBAR, your Hedera account is opening…</span>
          : <span className="text-muted-foreground">Opening your Hedera account, sending {starter?.hbar ?? 10} testnet HBAR…</span>;
  return (
    <Box title={<span>[W] Wallet</span>} right={<span><span className="text-muted-foreground">Portfolio</span> {dollars(hbarUsd + tokenUsd)}</span>}>
      <Field label="Account" fade>
        {a?.account ? (
          <a href={`${HASHSCAN}/account/${a.account}`} target="_blank" rel="noreferrer" className="text-sky-400 hover:underline">
            {a.account}
            {a.evm ? <span className="ml-3 text-muted-foreground">{a.evm}</span> : null}
          </a>
        ) : missing ? (
          <span>{a?.evm}</span>
        ) : acct.error ? (
          <span className="text-bad">{acct.error}</span>
        ) : a ? (
          <span className="text-muted-foreground">log in to trade on Hedera</span>
        ) : (
          <span className="text-muted-foreground italic">loading</span>
        )}
      </Field>
      <div className="grid gap-x-6 sm:grid-cols-2">
        <div className="grid grid-cols-[7.5rem_1fr_auto] gap-2"><span className="text-brand">HBAR</span><span className="text-right">{a ? amountText(a.hbar) : "-"}</span><span className="text-muted-foreground">{dollars(hbarUsd)}</span></div>
        {pool ? <div className="grid grid-cols-[7.5rem_1fr_auto] gap-2"><span className="text-brand">{pool.symbol}</span><span className="text-right">{amountText(amount)}</span><span className="text-muted-foreground">{dollars(tokenUsd)}</span></div> : <span />}
      </div>
      <div className="grid grid-cols-[7.5rem_1fr] gap-2">
        <span className="text-brand">Status</span>
        <span className="min-w-0">
          {setup ?? status ?? "Ready."}
          {hash && !setup ? (
            <a href={explorer("tx", hash)} target="_blank" rel="noreferrer" className="ml-2 text-sky-400 underline">
              {explorerName()}
            </a>
          ) : null}
        </span>
      </div>
    </Box>
  );
};


