import { useEffect, useMemo, useState } from "react";
import { formatUnits, type Address, type Hex } from "viem";
import { useTrades } from "./ledger";
import { landed, loadAssets, review, sendMove, spendable, type Asset, type Move, type Network } from "./move";
import { ETH } from "./swaps";
import { EVM } from "./chains";
import { Action, Field, Modal, num } from "./ui";

const INPUT = "w-full border-b border-brand/70 bg-transparent outline-none placeholder:text-muted-foreground focus:border-foreground";
const PARTS = [25n, 50n, 100n];

const message = (e: unknown) => ((e as { shortMessage?: string }).shortMessage ?? (e as Error).message).slice(0, 160);
const amountText = (n: bigint, a: Asset) => formatUnits(n, a.decimals);

export type MoveStatus = (tone: "info" | "good" | "bad", text: string, hash?: Hex) => void;

export const MoveModal = ({ network, account, open, onStatus, onDone, onClose }: { network: Network; account: Address; open: string[]; onStatus: MoveStatus; onDone: () => void; onClose: () => void }) => {
  const trades = useTrades();
  const tokens = useMemo(
    () => (network === "hedera" ? [] : [...new Set([EVM[network].weth, EVM[network].usdc, ...open, ...trades.filter(t => t.account.toLowerCase() === account.toLowerCase() && (t.chain ?? 8453) === EVM[network].id).map(t => t.token)].map(t => t.toLowerCase()))].filter(t => t !== ETH)),
    [network, account, open.join(), trades],
  );
  const [assets, setAssets] = useState<Asset[]>();
  const [token, setToken] = useState<string | null>(null);
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [move, setMove] = useState<Move>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => {
    let live = true;
    setAssets(undefined);
    setMove(undefined);
    loadAssets(network, account, tokens)
      .then(a => live && (setAssets(a), setError(undefined)))
      .catch(e => live && setError(message(e)));
    return () => {
      live = false;
    };
  }, [network, account, tokens.join()]);
  const asset = assets?.find(a => a.token === token) ?? assets?.[0];

  const check = async () => {
    if (!asset || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      setMove(await review(network, account, asset, to, amount, tokens));
    } catch (e) {
      setError(message(e));
    }
    setBusy(false);
  };

  const send = async () => {
    if (!move || busy) return;
    const what = `${amountText(move.amount, move.asset)} ${move.asset.symbol}`;
    setBusy(true);
    setError(undefined);
    let hash: Hex;
    try {
      hash = await sendMove(move);
    } catch (e) {
      setError(message(e));
      setBusy(false);
      return;
    }
    onStatus("info", `sending ${what}`, hash);
    onClose();
    try {
      if (await landed(network, hash)) onStatus("good", `sent ${what}`, hash);
      else onStatus("bad", `${what} was not sent. The transfer failed`, hash);
    } catch {
      onStatus("info", `${what} is on its way. Check the link to see if it arrived`, hash);
    }
    onDone();
  };

  return (
    <Modal title="Move funds" onClose={onClose}>
      {move ? (
        <>
          {[["send", `${amountText(move.amount, move.asset)} ${move.asset.symbol}`], ["to", move.to]].map(([label, value]) => (
            <div key={label} className="grid grid-cols-[7.5rem_1fr] gap-2">
              <span className="text-brand">{label}</span>
              <span className="min-w-0 [overflow-wrap:anywhere]">{value}</span>
            </div>
          ))}
          <Field label="network">{network === "hedera" ? "Hedera testnet" : EVM[network].name}</Field>
          {move.warning ? <p className="mt-2 text-bad">{move.warning}</p> : null}
          <p role="status" className={`my-2 ${error ? "text-bad" : "text-muted-foreground"}`}>{error ?? (busy ? "Confirm in your wallet." : "Check the address. A transfer cannot be undone.")}</p>
          <div className="flex gap-3">
            <Action onClick={() => (setMove(undefined), setError(undefined))} disabled={busy}>Back</Action>
            <Action onClick={send} disabled={busy}>Send</Action>
          </div>
        </>
      ) : (
        <form
          onSubmit={e => {
            e.preventDefault();
            void check();
          }}
        >
          <div className="grid grid-cols-[7.5rem_1fr] gap-2">
            <span className="text-brand">coin</span>
            <span className="flex max-h-36 min-w-0 flex-wrap gap-x-4 overflow-y-auto">
              {assets?.map(a => (
                <button
                  key={a.token ?? "native"}
                  type="button"
                  aria-pressed={a === asset}
                  title={a.token ?? undefined}
                  onClick={() => (setToken(a.token), setAmount(""), setError(undefined))}
                  className={a === asset ? "text-foreground underline" : "text-muted-foreground hover:text-foreground"}
                >
                  {a.symbol}
                </button>
              )) ?? <span className="text-muted-foreground">{error ? "" : "loading"}</span>}
            </span>
          </div>
          <div className="grid grid-cols-[7.5rem_1fr] gap-2">
            <label htmlFor="move-to" className="text-brand">to</label>
            <input id="move-to" autoFocus autoComplete="off" spellCheck={false} value={to} onChange={e => setTo(e.target.value)} placeholder={network === "hedera" ? "0.0.1234 or 0x address" : "0x address"} className={INPUT} />
          </div>
          <div className="grid grid-cols-[7.5rem_1fr] gap-2">
            <label htmlFor="move-amount" className="text-brand">amount</label>
            <span className="flex min-w-0 gap-4">
              <input id="move-amount" autoComplete="off" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} className={INPUT} />
              {asset
                ? PARTS.map(p => (
                    <button key={String(p)} type="button" onClick={() => setAmount(amountText((spendable(asset) * p) / 100n, asset))} className="text-muted-foreground hover:text-foreground">
                      {p === 100n ? "max" : `${p}%`}
                    </button>
                  ))
                : null}
            </span>
          </div>
          <Field label="you can send" fade>{asset ? `${num(Number(amountText(spendable(asset), asset)), 8)} ${asset.symbol}` : ""}</Field>
          <p role="status" className={`my-2 ${error ? "text-bad" : "text-muted-foreground"}`}>{error ?? (network === "hedera" ? "Sends on Hedera testnet only." : `Sends on ${EVM[network].name} only. The other wallet must use ${EVM[network].name} too.`)}</p>
          <Action disabled={busy || !asset || !to || !amount}>{busy ? "Checking" : "Review"}</Action>
        </form>
      )}
    </Modal>
  );
};
