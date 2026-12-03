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

**Pool** shows the open token: its price, market cap, and its liquidity, volume
and buys against sells added up across all its Uniswap pools. The green number in Txns is buys and the red one is sells. Trades come from its three deepest pools, each row tagged with its pair, like WETH v3.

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

The funnel on a column title filters it: least liquidity on **liq**, oldest pool
on **age**, and ETH or USDC pairs and hiding stablecoins and wrapped ETH and BTC
on **token**. `1` to `4` step through the same filters. Markets shows one pool
per coin, the deepest, and leaves out pools with little trading and young pools
that claim more liquidity than they could have, since their price is likely made
up: over $1M in the first day, over $5M in the first week, or over $1M that
trades less than 1% of it in a day.

The last column warns you about a pool. Hover an icon for the reason.

- ⚠️ the price looks made up, liquidity is under $50K, or sells are twice the
  buys this hour.
- 🆕 the pool is under an hour old.
- 🔥 it trades over 3x its daily pace this hour.

The arrows on a column title sort by it, high to low. Click again for low to
high, and a third time to go back to the list's own order. Your choice is remembered.

Move with `↑` `↓` and press `enter`.

## Profit

`L` opens a calendar of what you made and lost each day. `B` opens the
leaderboard.
