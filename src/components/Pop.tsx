import type { CSSProperties } from "react";

export const POP_MS = 2100;

export const Pop = ({ text, good, style }: { text: string; good: boolean; style: CSSProperties }) => (
  <span className="cha absolute" style={style}>
    <span className={`cha-zoom cha-big ${good ? "text-good" : "text-bad"}`}>
      {[...text].map((ch, i, all) => (
        <span key={i} className="cha-ch" style={{ animationDelay: `${Math.abs(i - (all.length - 1) / 2) * 55}ms` }}>
          {ch}
        </span>
      ))}
    </span>
  </span>
);
