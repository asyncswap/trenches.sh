import type { ProviderInterface } from "@base-org/account";
import { useEffect, useState } from "react";
import { formatEther, parseAbi, parseEther, type Address, type Hex } from "viem";
import { base } from "viem/chains";
import { NATIVE_TOKEN, type SignedPermission } from "../../agents/house/permission";
import { Action, Field, INPUT, Modal } from "./ui";
import { FORK, publicClient } from "./wallet";

const MANAGER = "0xf85210B21cC50302F477BA56686d2019dC9b67Ad";
const DAY = 86_400_000;
const MAX_ETH = 0.01;
const abi = parseAbi([
  "struct SpendPermission { address account; address spender; address token; uint160 allowance; uint48 period; uint48 start; uint48 end; uint256 salt; bytes extraData; }",
  "struct PeriodSpend { uint48 start; uint48 end; uint160 spend; }",
  "function getCurrentPeriod(SpendPermission permission) view returns (PeriodSpend)",
  "function isRevoked(SpendPermission permission) view returns (bool)",
]);

let provider: ProviderInterface | undefined;
const baseAccount = async () => {
  const { createBaseAccountSDK } = await import("@base-org/account");
  return (provider ??= createBaseAccountSDK({ appName: "trenches", appChainIds: [base.id], preference: { telemetry: false } }).getProvider());
};

const statusOf = async ({ permission: p }: SignedPermission) => {
  const args = [{ ...p, account: p.account as Address, spender: p.spender as Address, token: p.token as Address, allowance: BigInt(p.allowance), salt: BigInt(p.salt), extraData: p.extraData as Hex }] as const;
  if (await publicClient.readContract({ address: MANAGER, abi, functionName: "isRevoked", args })) return "revoked";
  if (Date.now() / 1000 >= p.end) return "expired";
  const { spend } = await publicClient.readContract({ address: MANAGER, abi, functionName: "getCurrentPeriod", args });
  return `${formatEther(BigInt(p.allowance) - spend)} ETH left this period`;
};

const api = async <T,>(init?: RequestInit): Promise<T> => {
  const res = await fetch("/api/dev/permission", init);
  const body = await res.json();
  if (!res.ok) throw new Error(body.error);
  return body as T;
};

const post = async (body: unknown) => (await api<{ saved: SignedPermission }>({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).saved;

const useEth = (address: string | undefined, refresh: number) => {
  const [eth, setEth] = useState<string>();
  useEffect(() => {
    setEth(undefined);
    if (!address) return;
    let live = true;
    publicClient
      .getBalance({ address: address as Address })
      .then(b => live && setEth(`${formatEther(b)} ETH`))
      .catch(() => live && setEth("unknown"));
    return () => {
      live = false;
    };
  }, [address, refresh]);
  return eth ?? "—";
};

const SpendModal = ({ onClose }: { onClose: () => void }) => {
  const [agent, setAgent] = useState<string>();
  const [saved, setSaved] = useState<SignedPermission | null>(null);
  const [account, setAccount] = useState<string>();
  const [amount, setAmount] = useState("0.001");
  const [days, setDays] = useState("1");
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<string>();
  const [message, setMessage] = useState<{ bad?: boolean; text: string }>({ text: "Ready." });
  const [refresh, setRefresh] = useState(0);
  const agentEth = useEth(agent, refresh);
  const accountEth = useEth(account, refresh);

  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    try {
      setMessage({ text: await work() });
    } catch (e) {
      setMessage({ bad: true, text: (e as Error).message || "the wallet closed the request" });
    }
    setBusy(false);
    setRefresh(r => r + 1);
  };

  useEffect(() => {
    api<{ agent: string; saved: SignedPermission | null }>()
      .then(r => (setAgent(r.agent), setSaved(r.saved)))
      .catch(e => setMessage({ bad: true, text: (e as Error).message }));
  }, []);

  useEffect(() => {
    setState(undefined);
    if (!saved) return;
    let live = true;
    statusOf(saved)
      .then(s => live && setState(s))
      .catch(e => live && setState(`unavailable: ${(e as Error).message.slice(0, 100)}`));
    return () => {
      live = false;
    };
  }, [saved, refresh]);

  const value = Number(amount);
  const length = Number(days);
  const problem = !(value > 0 && value <= MAX_ETH) ? `allowance must be between 0 and ${MAX_ETH} ETH` : !(Number.isInteger(length) && length >= 1 && length <= 7) ? "use 1 to 7 days" : undefined;
  const owns = FORK || (!!account && account.toLowerCase() === saved?.permission.account.toLowerCase());

  const connect = () =>
    run(async () => {
      const [first] = (await (await baseAccount()).request({ method: "eth_requestAccounts" })) as string[];
      if (!first) throw new Error("no account returned");
      setAccount(first);
      return "Connected.";
    });

  const sign = () =>
    run(async () => {
      if (FORK) {
        setSaved(await post({ eth: amount, days: length }));
        return "Signed on the fork. Nothing has been spent.";
      }
      const { requestSpendPermission } = await import("@base-org/account/spend-permission/browser");
      const start = new Date(Date.now() - 60_000);
      const permission = await requestSpendPermission({
        provider: await baseAccount(),
        account: account!,
        spender: agent!,
        token: NATIVE_TOKEN,
        chainId: base.id,
        allowance: parseEther(amount),
        periodInDays: 1,
        start,
        end: new Date(start.getTime() + length * DAY),
      });
      setSaved(await post(permission));
      return "Signed and saved. Nothing has been spent.";
    });

  const revoke = () =>
    run(async () => {
      if (FORK) {
        await api({ method: "DELETE" });
        return "Revoked.";
      }
      const { requestRevoke } = await import("@base-org/account/spend-permission/browser");
      await requestRevoke({ provider: await baseAccount(), permission: saved as never });
      return "Revoke sent. Press Refresh in a few seconds to confirm it.";
    });

  return (
    <Modal title={FORK ? "Agent spending on the fork" : "Agent spending"} onClose={onClose}>
      <Field label="Agent" fade>{agent ?? "—"}</Field>
      <Field label="Agent gas">{agentEth}</Field>
      <Field label="From" fade>{FORK ? "anvil smart account" : (account ?? "not connected")}</Field>
      {FORK ? null : <Field label="Balance">{accountEth}</Field>}
      <Field label="Allowance">
        <input aria-label="ETH per day" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} className={INPUT} /> ETH per day
      </Field>
      <Field label="Lasts">
        <input aria-label="Days" inputMode="numeric" value={days} onChange={e => setDays(e.target.value)} className={INPUT} /> days
      </Field>
      <p className={`my-2 ${problem ? "text-bad" : "text-muted-foreground"}`}>
        {problem ?? `The agent can take up to ${amount} ETH a day, ${Number((value * length).toFixed(8))} ETH in total, until you revoke it or it ends.`}
      </p>
      <div className="flex flex-wrap gap-3">
        {FORK ? null : <Action onClick={connect} disabled={busy}>{account ? "Switch account" : "Connect Base Account"}</Action>}
        <Action onClick={sign} disabled={busy || !agent || !!problem || (!FORK && !account)}>Sign permission</Action>
      </div>
      {saved ? (
        <div className="mt-4 border-t border-brand/30 pt-3">
          <Field label="Signed by" fade>{saved.permission.account}</Field>
          <Field label="Allowance">{formatEther(BigInt(saved.permission.allowance))} ETH per day</Field>
          <Field label="Ends">{new Date(saved.permission.end * 1000).toLocaleString()}</Field>
          <Field label="Status" fade>{state ?? "checking"}</Field>
          <div className="mt-3 flex flex-wrap gap-3">
            <Action onClick={() => setRefresh(r => r + 1)} disabled={busy}>Refresh</Action>
            <Action onClick={revoke} disabled={busy || !owns || state === "revoked"}>Revoke</Action>
          </div>
        </div>
      ) : null}
      <p role="status" className={`mt-3 break-words ${message.bad && !busy ? "text-bad" : "text-muted-foreground"}`}>{busy ? "Working." : message.text}</p>
    </Modal>
  );
};

export default SpendModal;
