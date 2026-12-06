import { useMemo } from "react";
import { ChevronRight, Coins } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useTrades } from "../../trade/ledger";
import { tokenPool, usd, type TokenPool } from "../../trade/market";
import { totalUsd, usePortfolio } from "../../trade/portfolio";
import { ETH, WETH } from "../../trade/swaps";
import { num, TokenIcon, usePoll } from "../../trade/ui";
import { openLogin, useWallet } from "../../trade/wallet";
import { Empty, Rows } from "../bits";
import { go } from "../nav";
import { poolCache } from "./Markets";

const ETH_IMAGE = "https://raw.githubusercontent.com/ethereum-optimism/ethereum-optimism.github.io/master/data/ETH/logo.svg";

const marketOf = (address: string) => (address === ETH ? WETH : address).toLowerCase();

export const PortfolioPage = () => {
  const { account } = useWallet();
  const holdings = usePortfolio(account, [], 0);
  const trades = useTrades();
  const symbols = useMemo(() => Object.fromEntries(trades.map(t => [t.token.toLowerCase(), t.symbol])), [trades]);
  const held = (holdings ?? []).filter(h => h.amount > 0).sort((a, b) => b.amount * b.priceUsd - a.amount * a.priceUsd);
  const keys = [...new Set(held.map(h => marketOf(h.address)))].sort().join();
  const markets = usePoll(
    async () => Object.fromEntries((await Promise.all(keys.split(",").filter(Boolean).map(async a => [a, await tokenPool(a).catch(() => null)] as const))).filter(([, p]) => p)) as Record<string, TokenPool>,
    [keys],
    120_000,
  ).value;

  const open = (p?: TokenPool) => {
    if (!p) return;
    poolCache.set(p.address.toLowerCase(), p);
    go(`/alt/pool/${p.address.toLowerCase()}`);
  };

  if (!account)
    return (
      <Empty>
        <Button size="sm" onClick={() => openLogin()}>
          Log in to see your coins
        </Button>
      </Empty>
    );

  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <Card className="gap-1 px-6 py-6">
        <p className="text-sm text-muted-foreground">Portfolio on Base</p>
        <p className="text-4xl font-medium tracking-[-0.02em] tabular-nums">{holdings ? usd(totalUsd(holdings, {})) : <Skeleton className="h-10 w-32" />}</p>
      </Card>
      <Card className="p-2">
        {!holdings ? (
          <Rows n={4} />
        ) : !held.length ? (
          <Empty icon={Coins}>No coins yet.</Empty>
        ) : (
          <ul className="grid">
            {held.map(h => {
              const p = markets?.[marketOf(h.address)];
              const eth = h.address === ETH;
              const symbol = eth ? "ETH" : (p?.base.symbol ?? symbols[h.address.toLowerCase()] ?? "Coin");
              const name = eth ? "Ether" : (p?.base.name ?? h.address);
              return (
                <li key={h.address}>
                  <button type="button" disabled={!p} onClick={() => open(p)} className="group flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left transition-colors hover:bg-muted disabled:cursor-default disabled:hover:bg-transparent">
                    <TokenIcon token={{ symbol, address: h.address, image: eth ? ETH_IMAGE : p?.base.image }} className="size-9" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">{symbol}</div>
                      <div className="fade-x overflow-hidden text-xs whitespace-nowrap text-muted-foreground">{name}</div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-sm tabular-nums">{h.priceUsd ? usd(h.amount * h.priceUsd) : "—"}</div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        {num(h.amount, 4)} {symbol}
                      </div>
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-disabled:hidden" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
};
