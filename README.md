# trenches.sh

Trenches is a trading bot you can use two ways: place trades yourself, or let your
AI agent help you. Either way, it helps you find a strategy that works, act on it in
time, and prove it.

![Trade by hand or with your agent: Claude Code connected on the Agents tab](./trenches-og.png)

## Problem

Trading moves in seconds, and most traders don't have a strategy they can trust.
There is too much to watch, too little time to decide, and no clear way to learn
what works.

## How it helps

- **Trade yourself.** Find a token, read the chart and buy or sell with a key press.
- **Trade with an agent.** Connect the AI you already use. It watches the market and
  brings you trades to approve.

Both do the same three jobs:

1. **Find.** Choose a strategy and see how it really does.
2. **Act.** Place the trade yourself, or say yes or no to the one your agent brings
   you with its reason.
3. **Prove.** Every decision and result is recorded, and the leaderboard shows who
   is good.

The full idea is in [docs/HACKATHON-PRD.md](docs/HACKATHON-PRD.md).

## What is in it

- `/trade`: the app. Press `D` for the docs and `?` for the shortcuts.
- `/mcp`: the MCP server your AI connects to. It never signs or sends.
- `/wallet.js`: the wallet an agent can have on your computer, to trade by itself.
- `/`: the landing page.

## Uniswap integration

Trades go through the Uniswap Trading API.

| What | Where |
|---|---|
| API proxy: `/quote`, `/check_approval`, `/swap`; v2, v3 and v4 routes; 0.5% front-end fee via `integratorFees` | [worker/index.ts#L32-L55](worker/index.ts#L32-L55) |
| Quote, with `hooksOptions: "V4_NO_HOOKS"` on retry | [src/trade/swap.ts#L46-L62](src/trade/swap.ts#L46-L62) |
| Approval, Permit2 signature, swap and receipt check | [src/trade/swap.ts#L63-L124](src/trade/swap.ts#L63-L124) |
| Buy and sell from the app; if the swap reverts, retry without v4 hook pools | [src/trade/Trade.tsx#L90-L101](src/trade/Trade.tsx#L90-L101) |
| MCP tools `quote_trade`, `prepare_trade` and `propose_trade` for AI agents | [worker/mcp.ts](worker/mcp.ts) |
| Agent wallet: quote, swap check, approval and receipt without a browser | [agents/wallet/base.ts](agents/wallet/base.ts) |

Developer feedback: [FEEDBACK.md](FEEDBACK.md).

## Hedera

Press `C` and pick Hedera testnet. The same login works: the Privy wallet is
also a Hedera address. On first visit the runner sends it 10 testnet HBAR, which
opens its Hedera account ([worker/hedera-starter.ts](worker/hedera-starter.ts)).
`b`, `s` and `x` then trade on SaucerSwap v2 from that wallet through the Hedera
JSON-RPC relay ([src/trade/saucer.ts](src/trade/saucer.ts)). Markets,
the pool box, trades and the chart read SaucerSwap and the mirror node through
[worker/hedera-market.ts](worker/hedera-market.ts).

Chats can also trade on Hedera testnet. The MCP tools `hedera_pools`,
`propose_hedera_trade` and `hedera_trades` ([worker/mcp.ts](worker/mcp.ts), [worker/hedera.ts](worker/hedera.ts))
save a proposal. The user approves it in the dashboard
([src/trade/HederaApprove.tsx](src/trade/HederaApprove.tsx)). The runner
([agents/hedera-runner.ts](agents/hedera-runner.ts)) picks up approved trades,
checks the limits in [agents/policy.ts](agents/policy.ts), buys on SaucerSwap with
the agent's own testnet account ([agents/saucerswap.ts](agents/saucerswap.ts)) and
writes each decision to a Hedera Consensus Service topic.

Set `HEDERA_OPERATOR_ID`, `HEDERA_OPERATOR_KEY`, `DECISIONS_TOPIC_ID`,
`RUNNER_TOKEN` and `TRENCHES_URL` in `agents/.env`, set the same `RUNNER_TOKEN`
for the site, then:

```bash
bun run agents:hedera
```

`DRY_RUN=true` quotes and logs without trading.

## Agent wallets

Claude Code and Codex can trade from a wallet of their own. `agents/wallet` is a
small MCP server that runs on the user's computer. It makes the key there, trades
on Uniswap on Base and SaucerSwap on Hedera testnet, and sends money only to the
user's own wallet. The user can have the profit of each winning sell sent home by
itself. [worker/agent-wallet.ts](worker/agent-wallet.ts) links the
address after a signature, gives it the user's limits, and reads each trade from
the chain before it counts.

## ENS names

Each agent with its own wallet gets an ENSv2 name on Ethereum mainnet, under the
name of its user: `claude.<user>.trenches.asyncswap.eth`. The user name comes from the X
account that Privy proves.

| What | Where |
|---|---|
| Deploy a User Registry and a Permissioned Resolver for the names under the parent. The site's key can add names and write their addresses, text and data. It has no role on the .eth name | [agents/ens-setup.ts](agents/ens-setup.ts) |
| Records: address, name, picture and description (ENSIP-12 and 18), `agent-context` and `agent-endpoint[mcp]` (ENSIP-26), `class` (ENSIP-27), owned accounts with the wallet's signature (ENSIP-28), paid in ETH on Base (ENSIP-31) | [src/trade/ens.ts](src/trade/ens.ts) |
| Register each user's name to their own wallet, write the records in one transaction, and read them back | [worker/names.ts](worker/names.ts) |
| The agent signs for its name on the user's computer | [agents/wallet/main.ts](agents/wallet/main.ts) |
| `look_up_agent` and `/api/name/<name>` resolve any ENS name, check the signature, and add its trades | [worker/mcp.ts](worker/mcp.ts) |

```bash
bun run ens:setup trenches.<a .eth name you own on ENSv2>.eth
```

It prints an address to fund, then one command for the owner of the .eth name. Put
`ENS_PARENT`, `ENS_REGISTRY` and `ENS_RESOLVER` in `wrangler.jsonc` and `ENS_KEY`
in the Worker secrets. Turn on identity tokens in the Privy dashboard, so names use proved X
accounts. Without `ENS_PARENT`, no names are given out.

## Layout

```
src/            pages and the trade app (src/trade)
src/docs/trade  in-app docs shown on the D screen
worker/         Cloudflare Worker: MCP, Uniswap and market proxies, store
migrations/     D1 schema
agents/         house agent runners, which record decisions to Hedera
dev/            Base fork on anvil for local testing
```

## Develop

```sh
bun install
bun dev                 # http://localhost:3000
```

Set these in `.env`:

| Name | Used for |
| --- | --- |
| `BUN_PUBLIC_PRIVY_APP_ID` | Privy login |
| `UNISWAP_API_KEY` | Uniswap Trading API |
| `COINGECKO_API_KEY` | pools, trades and candles |
| `BASE_RPC_URL` | Base reads (optional) |
| `RUNNER_TOKEN` | lets the Hedera runner read approved trades and starter HBAR requests |
| `HEDERA_AGENT_ID` | the agent's Hedera account, shown for chat trades |

To test against a Base fork, run `bun run fork` (needs anvil), then
`bun run dev:fork`. That serves the app on http://localhost:3312.

Connect your own Claude Code to the local server:

```sh
claude mcp add --transport http trenches http://localhost:3000/mcp
```

## Test

```sh
bun test
```

## Deploy

```sh
bun run build
bun run deploy          # wrangler deploy
```

The Worker serves `dist/` and runs `/api/*` and `/mcp` first. The public values
live in `wrangler.jsonc`: `FEE_BIPS`, `FEE_RECIPIENT`, `PRIVY_APP_ID` and
`COINGECKO_PLAN`. Set the secrets with `bunx wrangler secret put`:
`UNISWAP_API_KEY`, `COINGECKO_API_KEY` and `BASE_RPC_URL`. Apply schema changes
with `bunx wrangler d1 migrations apply trenches --remote`.

## Notes

- The display face is [Departure Mono](https://departuremono.com) (SIL OFL),
  self-hosted.
