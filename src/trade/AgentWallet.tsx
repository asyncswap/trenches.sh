import { useState } from "react";
import { formatUnits, type Address } from "viem";
import { useCopy } from "./Agents";
import { saveChatPlan, useChatPlan } from "./chat";
import { linkWallet, pauseWallet, useConnections, type Connected } from "./connections";
import { EVM, TRADE_KEYS, type EvmKey } from "./chains";
import { evmClient, landed, review, sendMove, type Asset, type Network } from "./move";
import { rpc as hederaRpc } from "./saucer";
import { EnsName } from "./EnsName";
import { Action, Field, INPUT, Modal, num, usePoll } from "./ui";
import { FORK, useWallet } from "./wallet";

export const WALLET_APPS = ["Claude Code", "Codex"];
export const COINS: Record<Network, { symbol: string; name: string; note: string; picks: string[] }> = {
  ...(Object.fromEntries(TRADE_KEYS.map(k => [k, { symbol: "ETH", name: EVM[k].name, ...EVM[k].fund }])) as Record<EvmKey, { symbol: string; name: string; note: string; picks: string[] }>),
  hedera: { symbol: "HBAR", name: "Hedera testnet", note: "Test money, good for a first try.", picks: ["20", "50", "100"] },
};

export const walletCommand = (app: string, key: string) => {
  const site = location.origin === "https://trenches.sh" ? "" : ` ${location.origin}`;
  const flag = app === "Codex" ? "--env" : "-e";
  const env = FORK ? `${flag} BASE_RPC_URL=http://127.0.0.1:8545 ` : "";
  const cli = app === "Codex" ? "codex" : "claude";
  const run = `node ~/.trenches/wallet.mjs${site}`;
  return `curl -fsSL --create-dirs -o ~/.trenches/wallet.mjs ${location.origin}/wallet.js && TRENCHES_WALLET_KEY=${key} ${run} setup && { ${cli} mcp remove trenches-wallet >/dev/null 2>&1; ${cli} mcp add trenches-wallet ${flag} TRENCHES_WALLET_KEY=${key} ${env}-- ${run}; }`;
};

const balances = async (address: Address) => {
  const [eth, hbar] = await Promise.all([Promise.all(TRADE_KEYS.map(k => evmClient(k).getBalance({ address }).then(b => Number(formatUnits(b, 18)), () => undefined))), hederaRpc.getBalance({ address }).catch(() => undefined)]);
  return { eth: TRADE_KEYS.map((k, i) => ({ name: EVM[k].name, eth: eth[i] })), hedera: hbar === undefined ? undefined : Number(formatUnits(hbar, 18)) };
};

const problem = (e: unknown) => ((e as { shortMessage?: string }).shortMessage ?? (e as Error).message).slice(0, 160);

const SetUp = ({ agent }: { agent: Connected }) => {
  const [key, setKey] = useState<string>();
  const [error, setError] = useState<string>();
  const { label, copy } = useCopy();
  const { ens } = useConnections();
  const command = key && walletCommand(agent.app, key);
  return (
    <>
      <p>Give {agent.app} its own wallet and it can trade by itself, without asking you each time. It can only spend what you put in it.</p>
      <p className="mt-3 text-muted-foreground">The key is made on your computer and stays there. Trenches never has it.</p>
      {ens ? <p className="mt-3 text-muted-foreground">You and {agent.app} also get a name under {ens}. Names are public and show your X name with your wallet.</p> : null}
      {command ? (
        <>
          <code className="my-3 block border border-brand/40 p-3 break-all whitespace-pre-wrap text-sky-400">{command}</code>
          <Action onClick={() => copy(command)}>{label}</Action>
          <p className="mt-3 text-muted-foreground">Run it in your terminal, in the folder where you use {agent.app}. It needs Node. The wallet shows up here right away. Then start {agent.app === "Codex" ? "codex" : "claude"} again so it can use it.</p>
          <p role="status" className="mt-4 border border-dashed border-brand/60 px-3 py-2 text-brand">○ Waiting for the wallet. It shows up here.</p>
        </>
      ) : (
        <div className="mt-3">
          <Action onClick={() => void linkWallet(agent.id).then(r => setKey(r.key), e => setError(problem(e)))}>Make a wallet</Action>
        </div>
      )}
      {error ? <p role="alert" className="mt-3 text-bad">{error}</p> : null}
    </>
  );
};

const TopUp = ({ to, onSent }: { to: Address; onSent: () => void }) => {
  const { account } = useWallet();
  const [network, setNetwork] = useState<Network>("base");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: string; text: string }>();
  const coin = COINS[network];
  const send = async () => {
    if (!account || busy) return;
    setBusy(true);
    setNote({ tone: "text-muted-foreground", text: "Confirm in your wallet." });
    try {
      const native = { token: null } as Asset;
      const hash = await sendMove(await review(network, account, native, to, amount, []));
      setNote({ tone: "text-muted-foreground", text: `Sending ${amount} ${coin.symbol}.` });
      const ok = await landed(network, hash);
      setNote(ok ? { tone: "text-good", text: `Sent ${amount} ${coin.symbol}.` } : { tone: "text-bad", text: "The transfer failed." });
      if (ok) setAmount("");
      onSent();
    } catch (e) {
      setNote({ tone: "text-bad", text: problem(e) });
    }
    setBusy(false);
  };
  return (
    <form
      className="mt-4"
      onSubmit={e => {
        e.preventDefault();
        void send();
      }}
    >
      <h3 className="text-brand">Top up</h3>
      <Field label="network" className="whitespace-normal!">
        <span className="flex flex-wrap gap-x-4">
          {(Object.keys(COINS) as Network[]).map(n => (
            <button key={n} type="button" aria-pressed={n === network} onClick={() => (setNetwork(n), setAmount(""), setNote(undefined))} className={n === network ? "text-foreground underline" : "text-muted-foreground hover:text-foreground"}>
              {COINS[n].name}
            </button>
          ))}
        </span>
      </Field>
      <Field label="amount" className="whitespace-normal!">
        <span className="flex flex-wrap items-center gap-x-4">
          {coin.picks.map(v => (
            <button key={v} type="button" aria-pressed={v === amount} onClick={() => setAmount(v)} className={v === amount ? "text-foreground underline" : "text-muted-foreground hover:text-foreground"}>
              {v}
            </button>
          ))}
          <span className="flex items-center gap-x-2">
            <input aria-label={`Amount in ${coin.symbol}`} inputMode="decimal" autoComplete="off" placeholder="your own" value={amount} onChange={e => setAmount(e.target.value)} className={`${INPUT} placeholder:text-muted-foreground`} />
            <span className="text-muted-foreground">{coin.symbol}</span>
          </span>
        </span>
      </Field>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Action disabled={busy || !account || !amount}>{busy ? "Sending" : "Send"}</Action>
        <span role="status" className={`min-w-0 break-words ${note?.tone ?? "text-muted-foreground"}`}>{note?.text ?? (account ? coin.note : "Connect your wallet first.")}</span>
      </div>
    </form>
  );
};

const Ready = ({ agent, address }: { agent: Connected; address: Address }) => {
  const [sent, setSent] = useState(0);
  const [error, setError] = useState<string>();
  const { value } = usePoll(() => balances(address), [address, sent], 10_000);
  const { label, copy } = useCopy("copy address");
  const on = agent.walletOn === 1;
  const { sendProfits } = useChatPlan();
  const named = useConnections().names[agent.app];
  return (
    <>
      {named ? (
        <Field label="name" fade>
          <EnsName {...named} />
        </Field>
      ) : null}
      <Field label="address" fade>{address}</Field>
      <Field label="holds" fade>{value ? `${value.eth.map(c => (c.eth === undefined ? `no answer from ${c.name}` : `${num(c.eth, 4)} ETH on ${c.name}`)).join(", ")}, ${value.hedera === undefined ? "no answer from Hedera" : `${num(value.hedera, 4)} test HBAR`}` : "loading"}</Field>
      <Field label="status" className={on ? "text-good" : "text-brand"}>{on ? "trades by itself" : "paused"}</Field>
      <Field label="profits" className="whitespace-normal!">
        <span className="flex flex-wrap gap-x-4">
          {[false, true].map(send => (
            <button key={String(send)} type="button" aria-pressed={send === !!sendProfits} onClick={() => saveChatPlan({ sendProfits: send })} className={send === !!sendProfits ? "text-foreground underline" : "text-muted-foreground hover:text-foreground"}>
              {send ? "send to my wallet" : "keep in this wallet"}
            </button>
          ))}
        </span>
      </Field>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        <Action onClick={() => copy(address)}>{label}</Action>
        <Action onClick={() => void pauseWallet(agent.id, !on).then(() => setError(undefined), e => setError(problem(e)))}>{on ? "Pause trading" : "Let it trade"}</Action>
      </div>
      {error ? <p role="alert" className="mt-3 text-bad">{error}</p> : null}
      <TopUp to={address} onSent={() => setSent(n => n + 1)} />
      <p className="mt-4 text-muted-foreground">It spends up to your most per buy each time. To get money back, ask {agent.app} to sell its coins and send everything back. It can only send to your own wallet.</p>
      <p className="text-muted-foreground">The key is on your computer, in ~/.trenches/agents or in olive. If you lose it, the money in this wallet is gone.</p>
      <Reconnect agent={agent} />
    </>
  );
};

const Reconnect = ({ agent }: { agent: Connected }) => {
  const [key, setKey] = useState<string>();
  const [error, setError] = useState<string>();
  const { label, copy } = useCopy();
  const command = key && walletCommand(agent.app, key);
  return (
    <div className="mt-4">
      <p className="text-muted-foreground">If {agent.app} lost its wallet, get a new wallet key and run the command. The wallet stays the same.</p>
      {command ? (
        <>
          <code className="my-3 block border border-brand/40 p-3 break-all whitespace-pre-wrap text-sky-400">{command}</code>
          <Action onClick={() => copy(command)}>{label}</Action>
        </>
      ) : (
        <div className="mt-3">
          <Action onClick={() => void linkWallet(agent.id).then(r => setKey(r.key), e => setError(problem(e)))}>New wallet key</Action>
        </div>
      )}
      {error ? <p role="alert" className="mt-3 text-bad">{error}</p> : null}
    </div>
  );
};

export const AgentWalletModal = ({ agent, onClose }: { agent: Connected; onClose: () => void }) => (
  <Modal title={`${agent.app} wallet`} onClose={onClose}>
    {agent.wallet ? <Ready agent={agent} address={agent.wallet as Address} /> : <SetUp agent={agent} />}
  </Modal>
);
