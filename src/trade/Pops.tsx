import { useEffect, useState } from "react";
import { POP_MS, Pop } from "../components/Pop";
import type { PnlPop } from "./pop";

let show: (p: PnlPop) => void = () => {};
export const showPop = (p: PnlPop | undefined) => p && show(p);

export const Pops = () => {
  const [pop, setPop] = useState<PnlPop & { id: number }>();
  useEffect(() => {
    show = p => setPop(last => ({ ...p, id: (last?.id ?? 0) + 1 }));
    return () => {
      show = () => {};
    };
  }, []);
  useEffect(() => {
    if (!pop) return;
    const t = setTimeout(() => setPop(undefined), POP_MS);
    return () => clearTimeout(t);
  }, [pop]);
  return <div className="pointer-events-none fixed inset-0 z-[60] overflow-hidden max-sm:top-[42%]">{pop ? <Pop key={pop.id} text={pop.text} good={pop.good} style={{ left: "50%", top: "45%" }} /> : null}</div>;
};
