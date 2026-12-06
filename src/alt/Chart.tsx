import { Area, AreaChart as Plot, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Empty } from "./bits";
import { ChartNoAxesColumn } from "lucide-react";

export type Point = { t: number; v: number };

const config = { v: { label: "Price", color: "var(--chart-1)" } } satisfies ChartConfig;

const time = (t: number, span: number) =>
  new Date(t).toLocaleString(undefined, span > 2 * 86_400_000 ? { month: "short", day: "numeric" } : { hour: "numeric", minute: "2-digit" });

export const AreaChart = ({ points, format }: { points: Point[]; format: (v: number) => string }) => {
  if (points.length < 2) return <Empty icon={ChartNoAxesColumn}>Not enough trades for a chart yet.</Empty>;
  const span = points.at(-1)!.t - points[0]!.t;
  return (
    <ChartContainer config={config} className="aspect-auto h-64 w-full">
      <Plot data={points} margin={{ left: 0, right: 0, top: 8 }}>
        <defs>
          <linearGradient id="alt-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--color-v)" stopOpacity={0.35} />
            <stop offset="95%" stopColor="var(--color-v)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="t" tickLine={false} axisLine={false} tickMargin={8} minTickGap={48} tickFormatter={t => time(t, span)} />
        <YAxis dataKey="v" domain={["auto", "auto"]} hide />
        <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="line" labelFormatter={(_, p) => time(p[0]?.payload.t, 0)} formatter={v => <span className="font-mono font-medium tabular-nums">{format(Number(v))}</span>} />} />
        <Area dataKey="v" type="monotone" fill="url(#alt-fill)" stroke="var(--color-v)" strokeWidth={2} isAnimationActive={false} />
      </Plot>
    </ChartContainer>
  );
};
