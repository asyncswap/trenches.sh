# Uniswap Trading API feedback

trenches.sh trades new token pairs on Base through the Uniswap Trading API. People trade by hand, or an AI in their own chat proposes a trade over MCP and they approve it with their wallet.

## What worked well

- One API for v2, v3 and v4 on Base. `protocols: ["V2", "V3", "V4"]` with `routingPreference: "BEST_PRICE"` found routes for new pairs within minutes of their pools appearing.
- `integratorFees` made the 0.5% front-end fee a single field on `/quote`, with no contract of our own.
- `/swap` returns a ready transaction, so an AI agent can prepare a trade and leave signing to the user's wallet.
- `x-erc20eth-enabled` let us pay with native ETH without wrapping first.

## What was hard

- **Routes through v4 hook pools can revert.** A quote routed through a v4 pool with a hook, and the swap reverted onchain. The user paid gas for nothing. We now retry with `hooksOptions: "V4_NO_HOOKS"`. A flag on the quote that says a route uses hook pools, or a simulation result before `/swap`, would let us choose before sending.
- **Some new v4 pools have no route.** A coin can have a v4 pool with live trades while `/quote` answers 404 `NoRouteFoundError`, also with `hooksOptions` set to include hooks. We now ask for a small quote first and tell the agent to skip the coin. A reason in the answer, such as a hook that is not supported, would help.
- **Headers are easy to miss.** `x-universal-router-version`, `x-permit2-disabled` and `x-erc20eth-enabled` change what the API returns, and we found them by trial. One page listing every header and its effect would help.
- **Approvals are two steps.** Selling a token needs an ERC-20 approval to Permit2, then `/check_approval`, then the swap. For an agent preparing transactions for a user, one call that returns every transaction in order would be simpler.

## Requests

- A field on the quote naming the pools and hooks on the route.
- The reason when a pair has no route.
- A dry run of the swap transaction before it is returned.
- A list of supported headers with examples, in the API reference.
