import { useEffect, useState, type ReactNode } from "react";
import type { HederaPool } from "../../worker/hedera";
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

export const HederaMarkets = ({ onBuy, right }: { onBuy: (p: HederaPool) => void; right?: ReactNode }) => {
  const pools = usePoll(loadPools, [], 30_000);
  const [cursor, setCursor] = useState(0);
  const list = pools.value ?? [];
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || document.querySelector("[role=dialog]")) return;
      if (e.key === "ArrowDown" || e.key === "j") (e.preventDefault(), setCursor(c => Math.min(list.length - 1, c + 1)));
      else if (e.key === "ArrowUp") (e.preventDefault(), setCursor(c => Math.max(0, c - 1)));
      else if ((e.key === "Enter" || e.key === "b") && list[cursor]) (e.preventDefault(), onBuy(list[cursor]!));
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
            <div key={p.tokenId} onMouseEnter={() => setCursor(i)} onClick={() => onBuy(p)} className={`${cols} cursor-pointer ${i === cursor ? "bg-brand/15" : ""}`}>
              <span className="text-brand">{i === cursor ? "›" : ""}</span>
              <span className="fade-x flex min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap">
                <TokenIcon token={{ symbol: p.symbol, address: p.tokenId }} />
                <span className="text-foreground">{p.symbol}</span>
                <span className="text-muted-foreground">{p.name}</span>
              </span>
              <span>{priceText(p.priceUsd)}</span>
              <span>{hbar(p.hbarDepth)}</span>
              <span className="text-muted-foreground">{p.fee / 10_000}%</span>
              <span className="text-good">buy</span>
            </div>
          ))}
        </div>
      </div>
    </Box>
  );
};

export const BuyHederaModal = ({ pool, onBought, onClose }: { pool: HederaPool; onBought: (id: string) => void; onClose: () => void }) => {
  const [amount, setAmount] = useState("5");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const n = Number(amount);
  const bad = !(n > 0) || n > MAX ? `Spend more than 0 and up to ${MAX} HBAR.` : undefined;
  const buy = async () => {
    if (bad || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      onBought((await meApi<{ id: string }>("/hedera/buy", { method: "POST", body: JSON.stringify({ tokenId: pool.tokenId, hbar: n }) })).id);
    } catch (e) {
      setError((e as Error).message === "log in first" ? "Log in first." : (e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Modal title="Buy on Hedera" onClose={onClose}>
      <Field label="Token">{pool.symbol} <span className="text-muted-foreground">{pool.tokenId}</span></Field>
      <Field label="Price">{priceText(pool.priceUsd)}</Field>
      <Field label="HBAR in pool">{hbar(pool.hbarDepth)}</Field>
      <Field label="Pays">the trenches agent account</Field>
      <label className="my-3 flex items-center gap-2">
        <span className="text-brand">HBAR</span>
        <input autoFocus value={amount} onChange={e => setAmount(e.target.value)} onKeyDown={e => e.key === "Enter" && buy()} inputMode="decimal" className={INPUT} />
      </label>
      {bad ? <p className="text-bad">{bad}</p> : null}
      {error ? <p className="text-bad">{error}</p> : null}
      <p className="text-muted-foreground">Testnet only. The agent account makes the trade within its limits and records it on a Hedera topic.</p>
      <div className="mt-3 flex gap-3">
        <Action onClick={buy} disabled={!!bad || busy}>{busy ? "sending" : `buy with ${amount} HBAR`}</Action>
      </div>
    </Modal>
  );
};

export const NetworkKey = ({ hedera, onClick }: { hedera: boolean; onClick: () => void }) => (
  <Key k="C" onClick={onClick}>
    {hedera ? "Hedera testnet" : "Base"}
  </Key>
);
