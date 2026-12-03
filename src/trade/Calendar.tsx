import { daysInMonth, leadDays, summarise, type Fill } from "./ledger";

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const money = (v: number) => {
  const sign = v < 0 ? "-" : "";
  const a = Math.abs(v);
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${sign}$${(a / 1e3).toFixed(1)}K`;
  if (a >= 1) return `${sign}$${a.toFixed(2)}`;
  return a > 0 ? `${sign}$${a.toFixed(3)}` : "$0";
};

export const toneOf = (v: number) => (v > 0 ? "text-good" : v < 0 ? "text-bad" : "text-muted-foreground");
const tile = (v: number, on: boolean) => (v > 0 ? (on ? "bg-good/55" : "bg-good/20") : v < 0 ? (on ? "bg-bad/55" : "bg-bad/20") : on ? "bg-muted-foreground/55" : "bg-muted-foreground/20");

type Props = { fills: Fill[]; y: number; m: number; day?: number; onPick: (day?: number) => void; compact?: boolean };

export const Calendar = ({ fills, y, m, day, onPick, compact }: Props) => {
  const now = new Date();
  const thisMonth = y === now.getFullYear() && m === now.getMonth();
  return (
    <div className={`mx-auto grid max-w-3xl grid-cols-7 gap-1 pb-1 text-center tabular-nums ${compact ? "" : "sm:gap-2"}`}>
      {WEEKDAYS.map(d => (
        <span key={d} className="text-brand">
          {d}
        </span>
      ))}
      {Array.from({ length: daysInMonth(y, m) }, (_, i) => {
        const d = i + 1;
        const s = summarise(fills.filter(f => new Date(f.ts).getDate() === d));
        const on = d === day;
        const today = thisMonth && d === now.getDate();
        const look = s.trades ? `${tile(s.usd, on)} ${on ? "text-foreground" : toneOf(s.usd)}` : on ? "bg-brand/55 text-foreground" : today ? "text-brand" : "text-muted-foreground hover:bg-muted/50";
        return (
          <button
            key={d}
            type="button"
            aria-label={`${d} ${MONTHS[m]}${s.trades ? `, ${money(s.usd)}` : ""}`}
            aria-pressed={on}
            onClick={() => onPick(on ? undefined : d)}
            style={i === 0 ? { gridColumnStart: leadDays(y, m) + 1 } : undefined}
            className={`min-w-0 overflow-hidden whitespace-nowrap ${compact ? "h-8 text-[10px] sm:text-[12px]" : "h-10 text-[10px] sm:h-12 sm:text-[14px]"} ${look}`}
          >
            {s.trades ? money(s.usd) : d}
          </button>
        );
      })}
    </div>
  );
};
