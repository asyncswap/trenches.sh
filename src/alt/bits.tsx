import { useState, type ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Check, Copy, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { Status } from "../trade/Logs";
import { short } from "../trade/ui";

export const PageHeader = ({ title, description, actions, children }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; children?: ReactNode }) => (
  <div className="flex flex-wrap items-end justify-between gap-4 pb-6">
    <div className="min-w-0">
      {children}
      <h1 className="text-xl font-medium tracking-[-0.02em]">{title}</h1>
      {description ? <p className="mt-1.5 text-[15px] text-foreground/75">{description}</p> : null}
    </div>
    {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
  </div>
);

export const StatCard = ({ label, value, hint, icon: Icon, className }: { label: string; value?: ReactNode; hint?: ReactNode; icon?: LucideIcon; className?: string }) => (
  <Card className={cn("@container/card gap-2 py-5", className)}>
    <CardHeader className="px-5">
      <CardDescription>{label}</CardDescription>
      <CardTitle className="text-xl font-medium tracking-[-0.01em] tabular-nums">{value ?? <Skeleton className="h-7 w-24" />}</CardTitle>
      {Icon ? (
        <CardAction>
          <span className="flex size-8 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Icon className="size-4" />
          </span>
        </CardAction>
      ) : null}
    </CardHeader>
    {hint ? <CardContent className="px-5 text-xs text-muted-foreground">{hint}</CardContent> : null}
  </Card>
);

export const Section = ({ title, description, icon: Icon, action, children, className, center }: { title: string; description?: ReactNode; icon?: LucideIcon; action?: ReactNode; children: ReactNode; className?: string; center?: boolean }) => (
  <section className={cn("min-w-0", className)}>
    <div className="flex min-h-8 items-center gap-3 pb-3">
      <h2 className={cn("flex flex-1 items-center gap-2 text-[13px] font-[550] text-foreground/80 after:ml-1 after:h-px after:flex-1 after:bg-border", center && "before:mr-1 before:h-px before:flex-1 before:bg-border")}>
        {Icon ? <Icon className="size-3.5 text-muted-foreground" /> : null}
        {title}
      </h2>
      {action}
    </div>
    {description ? <p className={cn("-mt-1 pb-3 text-[13px] text-muted-foreground", center && "text-center")}>{description}</p> : null}
    {children}
  </section>
);

export const Change = ({ value, className }: { value?: number | null; className?: string }) => {
  if (value === undefined || value === null || !Number.isFinite(value)) return <span className="text-muted-foreground">—</span>;
  const Icon = value >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <Badge variant="secondary" className={cn("gap-0.5 tabular-nums", value >= 0 ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-red-500/10 text-red-600 dark:text-red-400", className)}>
      <Icon />
      {Math.abs(value).toFixed(Math.abs(value) >= 100 ? 0 : 1)}%
    </Badge>
  );
};

export const Empty = ({ icon: Icon, children }: { icon?: LucideIcon; children: ReactNode }) => (
  <div className="flex flex-col items-center gap-3 py-10 text-center text-sm text-muted-foreground">
    {Icon ? (
      <span className="flex size-10 items-center justify-center rounded-full bg-muted">
        <Icon className="size-5" />
      </span>
    ) : null}
    {children}
  </div>
);

export const Rows = ({ n = 6 }: { n?: number }) => (
  <div className="space-y-3 py-2">
    {Array.from({ length: n }, (_, i) => (
      <Skeleton key={i} className="h-9 w-full" />
    ))}
  </div>
);

export const CopyLine = ({ text }: { text: string }) => {
  const [done, setDone] = useState(false);
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-lg border bg-muted/40 py-1 pr-1 pl-3">
      <code className="fade-x min-w-0 flex-1 overflow-hidden font-mono text-xs whitespace-nowrap">{text}</code>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Copy"
        onClick={() =>
          navigator.clipboard.writeText(text).then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          })
        }
      >
        {done ? <Check /> : <Copy />}
      </Button>
    </div>
  );
};

export const nameOf = (m: { ens?: string | null; handle?: string | null; wallet?: string | null }) => m.ens ?? (m.handle ? `@${m.handle}` : m.wallet ? short(m.wallet) : "anon");

export const showToast = (s: Status | undefined) => {
  if (!s) return toast.dismiss();
  if (s.tone === "good") toast.success(s.text);
  else if (s.tone === "bad") toast.error(s.text);
  else toast(s.text);
};

export const Side = ({ side }: { side: string }) => (
  <Badge variant="secondary" className={side === "buy" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : side === "sell" ? "bg-red-500/10 text-red-600 dark:text-red-400" : ""}>
    {side}
  </Badge>
);
