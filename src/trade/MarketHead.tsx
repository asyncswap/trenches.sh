import { ArrowDown, ArrowUp, ArrowUpDown, Funnel } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AGES, DEFAULT_FILTERS, LIQUIDITY, PAIRS, type Filters, type Sort, type SortKey } from "./discover";

type FilterId = "token" | "age" | "liq";

const liqText = (n: number) => (n ? `$${n / 1000}K+` : "any");

const active = (id: FilterId, f: Filters) =>
  id === "liq" ? f.minLiquidity !== 0 : id === "age" ? f.maxAge !== "any" : f.pair !== "any" || f.hideMajors;

const Option = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) => (
  <button type="button" onClick={onClick} className={`block w-full whitespace-nowrap px-2 text-left hover:bg-muted/60 ${on ? "text-brand" : "text-foreground"}`}>
    {on ? "› " : "  "}
    {children}
  </button>
);

const FilterMenu = ({ id, filters, onFilters }: { id: FilterId; filters: Filters; onFilters: (f: Filters) => void }) => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("mousedown", close);
    addEventListener("keydown", esc);
    return () => {
      removeEventListener("mousedown", close);
      removeEventListener("keydown", esc);
    };
  }, [open]);
  const on = active(id, filters);
  const set = (f: Partial<Filters>) => onFilters({ ...filters, ...f });
  return (
    <span ref={box} className="relative inline-flex">
      <button type="button" aria-label={`Filter ${id}`} title="Filter" onClick={() => setOpen(o => !o)} className={`hover:text-foreground ${on ? "text-brand" : "text-muted-foreground/60"}`}>
        <Funnel className="size-3" fill={on ? "currentColor" : "none"} />
      </button>
      {open ? (
        <div className="absolute top-6 left-0 z-30 min-w-[10rem] border border-brand/70 bg-background py-1 text-foreground normal-case">
          {id === "liq"
            ? LIQUIDITY.map(n => (
                <Option key={n} on={filters.minLiquidity === n} onClick={() => set({ minLiquidity: n })}>
                  {liqText(n)}
                </Option>
              ))
            : id === "age"
              ? AGES.map(a => (
                  <Option key={a} on={filters.maxAge === a} onClick={() => set({ maxAge: a })}>
                    {a === "any" ? "any age" : `under ${a}`}
                  </Option>
                ))
              : (
                  <>
                    {PAIRS.map(p => (
                      <Option key={p} on={filters.pair === p} onClick={() => set({ pair: p })}>
                        {p === "any" ? "any pair" : `${p} pairs`}
                      </Option>
                    ))}
                    <div className="my-1 border-border border-t" />
                    <Option on={filters.hideMajors} onClick={() => set({ hideMajors: !filters.hideMajors })}>
                      hide majors
                    </Option>
                  </>
                )}
          <div className="my-1 border-border border-t" />
          <Option on={false} onClick={() => onFilters(DEFAULT_FILTERS)}>
            reset filters
          </Option>
        </div>
      ) : null}
    </span>
  );
};

const SortIcon = ({ sort, k }: { sort: Sort; k: SortKey }) => {
  const Icon = sort?.key !== k ? ArrowUpDown : sort.desc ? ArrowDown : ArrowUp;
  return <Icon className={`size-3 ${sort?.key === k ? "text-brand" : "text-muted-foreground/60"}`} />;
};

const HEADS: { label: string; sort?: SortKey; filter?: FilterId }[] = [
  { label: "token", filter: "token" },
  { label: "pool" },
  { label: "age", sort: "age", filter: "age" },
  { label: "price", sort: "price" },
  { label: "mkt cap", sort: "mcap" },
  { label: "liq", sort: "liq", filter: "liq" },
  { label: "vol 1h", sort: "vol" },
  { label: "txns 5m", sort: "txns" },
  { label: "5m", sort: "change" },
  { label: "flags" },
];

export const MarketHead = ({
  cols,
  sort,
  onSort,
  filters,
  onFilters,
}: {
  cols: string;
  sort: Sort;
  onSort: (k: SortKey) => void;
  filters: Filters;
  onFilters: (f: Filters) => void;
}) => (
  <div className={`${cols} sticky top-0 z-10 bg-background text-sky-400`}>
    <span />
    {HEADS.map(h => (
      <span key={h.label} className="flex items-center gap-1.5 whitespace-nowrap">
        {h.sort ? (
          <button type="button" title="Sort" onClick={() => onSort(h.sort!)} className={`flex items-center gap-1 hover:text-foreground ${sort?.key === h.sort ? "text-foreground" : ""}`}>
            {h.label}
            <SortIcon sort={sort} k={h.sort} />
          </button>
        ) : (
          h.label
        )}
        {h.filter ? <FilterMenu id={h.filter} filters={filters} onFilters={onFilters} /> : null}
      </span>
    ))}
  </div>
);
