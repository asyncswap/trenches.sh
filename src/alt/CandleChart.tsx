import { useEffect, useRef, useState } from "react";
import {
  AreaSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  type IChartApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { cn } from "@/lib/utils";
import type { Line } from "../trade/backtest";
import type { Candle } from "../trade/market";

export const LINE_COLORS = ["#5b6cff", "#d97757"];
export type Now = "buy" | "sell" | "hold" | "wait";

const UP = "#10b981";
const DOWN = "#ef4444";

const local = (t: number) =>
  (t - new Date(t * 1000).getTimezoneOffset() * 60) as UTCTimestamp;

const dark = () => document.documentElement.classList.contains("dark");

const theme = () => {
  const d = dark();
  return {
    price: d ? "#fafafa" : "#171717",
    fillTop: d ? "rgba(250,250,250,0.16)" : "rgba(23,23,23,0.12)",
    fillBottom: d ? "rgba(250,250,250,0)" : "rgba(23,23,23,0)",
    text: d ? "#a1a1a1" : "#737373",
    grid: d ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.05)",
    cross: d ? "rgba(255,255,255,0.3)" : "rgba(0,0,0,0.25)",
    label: d ? "#262626" : "#171717",
    volume: d ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.08)",
  };
};

const decimals = (v: number) =>
  v >= 1000 ? 2 : v >= 1 ? 4 : Math.min(10, 2 - Math.floor(Math.log10(v)) + 2);

export const CandleChart = ({
  bars,
  lines = [],
  entries = [],
  exits = [],
  view = "",
  now,
  className,
}: {
  view?: string;
  now?: Now;
  bars: Candle[];
  lines?: Line[];
  entries?: number[];
  exits?: number[];
  className?: string;
}) => {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi>(null);
  const fitted = useRef("");
  const [tone, setTone] = useState(0);

  useEffect(() => {
    const t = theme();
    const c = createChart(box.current!, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: t.text,
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        fontSize: 11,
        attributionLogo: true,
      },
      grid: { vertLines: { color: t.grid }, horzLines: { color: t.grid } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.08, bottom: 0.2 } },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 4 },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: t.cross, labelBackgroundColor: t.label, style: LineStyle.Dashed },
        horzLine: { color: t.cross, labelBackgroundColor: t.label, style: LineStyle.Dashed },
      },
    });
    chart.current = c;
    const watch = new MutationObserver(() => {
      setTone(x => x + 1);
      const n = theme();
      c.applyOptions({
        layout: { textColor: n.text },
        grid: { vertLines: { color: n.grid }, horzLines: { color: n.grid } },
        crosshair: {
          vertLine: { color: n.cross, labelBackgroundColor: n.label },
          horzLine: { color: n.cross, labelBackgroundColor: n.label },
        },
      });
    });
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => {
      watch.disconnect();
      c.remove();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    const c = chart.current;
    if (!c || !bars.length) return;
    const t = theme();
    const last = bars.at(-1)!.c;
    const p = decimals(last);
    const volume = c.addSeries(HistogramSeries, {
      priceScaleId: "volume",
      priceFormat: { type: "volume" },
      color: t.volume,
      lastValueVisible: false,
      priceLineVisible: false,
    });
    c.priceScale("volume").applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
    volume.setData(bars.map(b => ({ time: local(b.t), value: b.v })));
    const candles = c.addSeries(AreaSeries, {
      lineColor: t.price,
      lineWidth: 2,
      topColor: t.fillTop,
      bottomColor: t.fillBottom,
      priceLineColor: t.cross,
      priceLineStyle: LineStyle.Dotted,
      crosshairMarkerRadius: 4,
      crosshairMarkerBorderColor: t.price,
      crosshairMarkerBackgroundColor: dark() ? "#0a0a0a" : "#ffffff",
      priceFormat: { type: "price", precision: p, minMove: 10 ** -p },
    });
    candles.setData(bars.map(b => ({ time: local(b.t), value: b.c })));
    const drawn = lines.map((l, i) => {
      const s = c.addSeries(LineSeries, {
        color: LINE_COLORS[i],
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        lastValueVisible: false,
        priceLineVisible: false,
        crosshairMarkerVisible: false,
      });
      s.setData(
        bars.flatMap((b, j) => (Number.isFinite(l.values[j]) ? [{ time: local(b.t), value: l.values[j]! }] : [])),
      );
      return s;
    });
    const markers = createSeriesMarkers(
      candles,
      [
        ...entries.map(i => ({ time: local(bars[i]!.t), position: "belowBar" as const, shape: "arrowUp" as const, color: UP, text: "Buy" })),
        ...exits.map(i => ({ time: local(bars[i]!.t), position: "aboveBar" as const, shape: "arrowDown" as const, color: DOWN, text: "Sell" })),
        ...(now
          ? [
              {
                time: local(bars.at(-1)!.t),
                position: now === "sell" ? ("aboveBar" as const) : ("belowBar" as const),
                shape: now === "buy" ? ("arrowUp" as const) : now === "sell" ? ("arrowDown" as const) : ("circle" as const),
                color: now === "buy" ? UP : now === "sell" ? DOWN : t.text,
                text: now === "buy" ? "Buy now" : now === "sell" ? "Sell now" : now === "hold" ? "Holding" : "Wait",
                size: 1.4,
              },
            ]
          : []),
      ].sort((a, b) => a.time - b.time),
    );
    if (fitted.current !== view) {
      fitted.current = view;
      c.timeScale().setVisibleLogicalRange({ from: bars.length - 140, to: bars.length + 4 });
    }
    return () => {
      if (chart.current !== c) return;
      markers.detach();
      [volume, candles, ...drawn].forEach(s => c.removeSeries(s));
    };
  }, [bars, lines, entries, exits, view, now, tone]);

  return <div ref={box} className={cn("relative min-h-0", className)} />;
};
