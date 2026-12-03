import { useState } from "react";
import { proveWallet, useConnections } from "./connections";
import { Key, useKeys } from "./ui";

export const ProveWallet = ({ wallet }: { wallet?: string }) => {
  const { wallets, ready } = useConnections();
  const [proving, setProving] = useState(false);
  const [problem, setProblem] = useState<string>();
  const unproved = ready && !!wallet && !wallets.includes(wallet.toLowerCase());
  const prove = () => {
    if (!wallet || proving) return;
    setProving(true);
    setProblem(undefined);
    proveWallet(wallet)
      .catch(e => setProblem(((e as { shortMessage?: string }).shortMessage ?? (e as Error).message).slice(0, 160)))
      .finally(() => setProving(false));
  };
  useKeys(e => (e.key === "v" && unproved ? prove() : false), [wallet, unproved, proving]);
  if (!unproved) return null;
  return (
    <div className="mt-2">
      <p className="flex flex-wrap gap-x-4 text-brand">
        Trades from this wallet do not count on the leaderboard yet.
        <Key k="v" onClick={prove}>{proving ? "sign in your wallet" : "prove it is yours"}</Key>
      </p>
      {problem ? <p role="alert" className="text-bad">{problem}</p> : null}
    </div>
  );
};
