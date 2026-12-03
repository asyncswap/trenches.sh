# TRADING

## The three keys that matter

```
b     buy the size you set
s     sell part of what you hold
x     sell all of it
```

Your wallet asks you to confirm each one.

## Size

`[` and `]` change how much ETH a buy spends. `(` and `)` change how much a sell
sells: 10%, 25%, 50% or 100% of what you hold. `S` opens the same settings, where
you can type your own buy size.

## ETH pools

In WETH/USDC you buy and sell ETH itself. `b` buys ETH and pays with USDC, and
`s` sells ETH for USDC. You need the USDC before you can buy.

## What a trade costs

- **0.5%** of each trade goes to trenches.
- **The pool's own fee** depends on the pool.
- **Gas** is paid in ETH, so keep a little.
- **Price impact** is how far your own trade moves the price. It is small in a
  deep pool and can be most of your money in a thin one.

A buy and a sell pay all of this twice. A coin has to rise by more than that
before you make anything.

## Route

Trades go through the Uniswap Trading API, which finds the path and sets the
slippage. If it has no route for a coin yet, the trade stops before your wallet
opens.

## Approvals

The first time you sell a coin, your wallet asks you to approve Permit2, the
contract Uniswap uses to move tokens. That approval has no limit. Each swap then
needs its own signature for the amount.

## Before you trade a new coin

Look at the liquidity, and at whether anyone is selling. Many new coins go to
zero, and some cannot be sold at all.
