# OVERVIEW

```
┌ Wallet ───────────────┐ ┌ Pool ─────────────────┐
│ balances and status   │ │ price, size, changes  │
└───────────────────────┘ └───────────────────────┘
┌ Agents ──────────────────── [a] [t] [c] [o] [l] ┐
│ the open tab                                    │
└─────────────────────────────────────────────────┘
```

## The boxes

**Wallet** shows your ETH and the open coin, your profit in this pool, and the
last thing that happened.

**Pool** shows the open pair: its price, market cap, liquidity, volume, and buys
against sells. The green number in Txns is buys and the red one is sells.

## The tabs

- `a` **Agents** connects your AI and lists what it decided.
- `t` **Trades** is every trade in the open pool. Yours have a star.
- `c` **Chart** is the price, with your own trades on it.
- `o` **Orders** is your own trades in the open pool.
- `l` **Logs** is what you and your agents did, newest first.

## Finding a coin

`/` searches from anywhere: type a name, symbol or address and press `enter`.

`f` opens Markets. `Tab` moves between the lists:

- **trending** has the most trades this hour.
- **top** has the most liquidity.
- **new** has the newest pools.
- **gainers** rose the most this hour.
- **spikes** trade far more this hour than they usually do.
- **traction** are under a day old, with real liquidity and more buys than sells.

`1` to `4` change the filters: least liquidity, oldest pool, ETH or USDC pairs,
and whether to hide stablecoins and wrapped ETH and BTC. Markets shows one pool
per coin, the deepest, and leaves out pools with little trading and pools under
a week old that claim millions in liquidity, since their price is likely made up.

Flags warn you about a pool: **suspect** looks like a made-up price, **thin** has under $50K of liquidity, **dumping**
has twice as many sells as buys this hour, **fresh** is under an hour old, and
**spike** trades over 3x its daily pace.

Move with `↑` `↓` and press `enter`.

## Profit

`L` opens a calendar of what you made and lost each day. `B` opens the
leaderboard.
