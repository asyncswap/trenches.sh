import { Check, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { PageHeader } from "../bits";
import { go } from "../nav";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { accessToken, openLogin, useWallet } from "../../trade/wallet";

type ProState = { ready: boolean; pro: boolean };

const proApi = async <T,>(path: string, method = "GET"): Promise<T> => {
  const token = await accessToken();
  const res = await fetch(`/api/pro${path}`, {
    method,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new Error((body as { error?: string }).error ?? `pro ${res.status}`);
  return body as T;
};

const useProButton = () => {
  const { account } = useWallet();
  const [state, setState] = useState<ProState>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    proApi<ProState>("").then(setState, () =>
      setState({ ready: false, pro: false }),
    );
  }, [account]);
  useEffect(() => {
    if (new URLSearchParams(location.search).get("pro") === "welcome")
      toast.success("Welcome to Pro.");
  }, []);
  const open = (path: string) => async () => {
    setBusy(true);
    try {
      location.href = (await proApi<{ url: string }>(path, "POST")).url;
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(false);
    }
  };
  if (!state?.ready) return { cta: "Coming soon", soon: true };
  if (!account) return { cta: "Log in to upgrade", action: openLogin };
  if (state.pro)
    return {
      cta: busy ? "Opening" : "Manage plan",
      action: busy ? undefined : open("/portal"),
    };
  return {
    cta: busy ? "Opening checkout" : "Upgrade to Pro",
    action: busy ? undefined : open("/checkout"),
  };
};

type Plan = {
  name: string;
  price: string;
  per?: string;
  description: string;
  features: string[];
  cta: string;
  action?: () => void;
  featured?: boolean;
  soon?: boolean;
};

const PLANS: Plan[] = [
  {
    name: "Free",
    price: "$0",
    description: "Everything you need to trade new pairs.",
    features: [
      "Markets, charts and trade tapes",
      "Trade from your own wallet",
      "Agents in your own chat",
      "PnL calendar",
      "A place on the leaderboard",
    ],
    cta: "Start trading",
    action: () => go("/alt/markets"),
  },
  {
    name: "Pro",
    price: "$200",
    per: "month",
    description: "For people who trade every day.",
    features: ["Everything in Free"],
    cta: "Coming soon",
    featured: true,
  },
];

export const PlansPage = () => {
  const pro = useProButton();
  return (
    <>
      <PageHeader
        title="Plans"
        description="Start free. Upgrade when you need more."
      />
      <div className="grid max-w-4xl gap-6 md:grid-cols-2">
        {PLANS.map((base) =>
          base.name === "Pro" ? { ...base, ...pro } : base,
        ).map((p) => (
          <Card
            key={p.name}
            className={cn("gap-6", p.featured && "border-primary/60 shadow-lg")}
          >
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg">{p.name}</CardTitle>
                {p.soon ? <Badge>Soon</Badge> : null}
              </div>
              <CardDescription>{p.description}</CardDescription>
              <div className="pt-2 text-4xl font-semibold tracking-tight tabular-nums">
                {p.price}
                {p.per ? (
                  <span className="text-base font-normal text-muted-foreground">
                    {" "}
                    / {p.per}
                  </span>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="flex-1">
              <ul className="grid gap-3 text-sm">
                {p.features.map((f) => (
                  <li key={f} className="flex items-center gap-3">
                    <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
                      {f.startsWith("Everything in") ? (
                        <Plus className="size-2.5" strokeWidth={3.5} />
                      ) : (
                        <Check className="size-2.5" strokeWidth={3.5} />
                      )}
                    </span>
                    {f}
                  </li>
                ))}
              </ul>
            </CardContent>
            <CardFooter>
              <Button
                className="w-full"
                variant={p.featured ? "default" : "outline"}
                disabled={!p.action}
                onClick={p.action}
              >
                {p.cta}
              </Button>
            </CardFooter>
          </Card>
        ))}
      </div>
    </>
  );
};
