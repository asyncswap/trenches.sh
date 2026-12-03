import { useEffect, useState } from "react";
import baseLogo from "../assets/chains/base.svg";
import hederaLogo from "../assets/chains/hedera.svg";
import { Modal } from "./ui";

export type Chain = "base" | "hedera";

const CHAINS: { id: Chain; name: string; dex: string; logo?: string }[] = [
  { id: "base", name: "Base", dex: "Uniswap", logo: baseLogo },
  { id: "hedera", name: "Hedera testnet", dex: "SaucerSwap", logo: hederaLogo },
];

export const chainName = (id: Chain) => CHAINS.find(c => c.id === id)!.name;

export const ChainPicker = ({ current, onPick, onClose }: { current: Chain; onPick: (c: Chain) => void; onClose: () => void }) => {
  const [sel, setSel] = useState(Math.max(0, CHAINS.findIndex(c => c.id === current)));
  const active = CHAINS[sel]!;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const n = CHAINS.length;
      if (e.key === "ArrowDown" || e.key === "j") (e.preventDefault(), e.stopImmediatePropagation(), setSel(s => (s + 1) % n));
      else if (e.key === "ArrowUp" || e.key === "k") (e.preventDefault(), e.stopImmediatePropagation(), setSel(s => (s + n - 1) % n));
      else if (e.key === "Enter") (e.preventDefault(), e.stopImmediatePropagation(), onPick(CHAINS[sel]!.id));
    };
    addEventListener("keydown", key, true);
    return () => removeEventListener("keydown", key, true);
  }, [sel]);

  return (
    <Modal title="Select chain" onClose={onClose}>
      <div className="flex min-h-56 flex-col sm:flex-row">
        <div className="w-full shrink-0 sm:w-64">
          {CHAINS.map((c, i) => (
            <button
              key={c.id}
              type="button"
              onMouseEnter={() => setSel(i)}
              onClick={() => onPick(c.id)}
              className={`grid w-full grid-cols-[1.5rem_1fr_auto] items-center gap-2 px-1 text-left ${i === sel ? "bg-sky-400 text-background" : "text-foreground"}`}
            >
              <span>{i === sel ? "▶" : ""}</span>
              <span>{c.name}</span>
              <span className={i === sel ? "" : "text-muted-foreground"}>{c.id === current ? "now" : c.dex}</span>
            </button>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-3 border-border border-t py-6 sm:border-t-0 sm:border-l">
          <div className="flex size-24 items-center justify-center">
            {active.logo ? (
              <img src={active.logo} alt="" className="max-h-full max-w-full object-contain" />
            ) : (
              <span aria-hidden className="flex size-full items-center justify-center rounded-full bg-foreground text-5xl text-background">ℏ</span>
            )}
          </div>
          <div className="h-5 w-full truncate text-center">{active.name}</div>
          <div className="text-muted-foreground">{active.dex}</div>
        </div>
      </div>
      <p className="mt-2 text-muted-foreground">↑/↓ move   enter select   esc close</p>
    </Modal>
  );
};
