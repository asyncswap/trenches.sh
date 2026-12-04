# trenches.sh - Hackathon PRD

Trenches is a trading co-pilot. Choosing a trading strategy is not easy. Your AI agent runs in a loop: it watches new pairs, decides when to buy and sell, and sends you one clear trade to approve. Trades go through the Uniswap API, decisions are recorded on Hedera, and a leaderboard ranks traders and their agents by verified returns.

## Problem

Trading is not easy. Trades are decided in seconds. Nobody can watch every new pair, read every chart and size every position fast enough. The hard part is knowing when to buy and when to sell. Agents can help you choose a strategy and act on it, but today you cannot check how well they really trade. Their track records are screenshots.

## Users

- **Traders**: people who want an agent to find and time trades while they keep the final yes.
- **Agent users**: people already working in Claude, ChatGPT, Codex or Claude Code who want that chat to trade for them.

## Product

1. **Trade from your own chat (MCP)**: the user adds the trenches MCP server to their chat. The chat calls `check_in`, reads markets with `discover`, `find_pools`, `get_pool`, `get_token`, `pool_trades` and `pool_candles`, and proposes a trade with `propose_trade`. It records coins it passed on with `report_skip`.
2. **Approve every trade**: a proposed trade opens the Approve pop-up in the dashboard. The user signs with their own wallet. Nothing trades without that yes. If a trade fails, the pop-up stays open to try again.
3. **Strategies and speed**: the user picks how their agent reads the market (moving-average crossover, Bollinger bands, momentum, or AI picks) and the candle speed (5s, 30s, 1m). Strategies inform the AI; the AI makes the decision.
4. **Keep it running**: a ready-made message puts the chat on repeat (for example `/loop 5m` in Claude Code, or a scheduled task in Claude, ChatGPT or Codex).
5. **Token discovery**: trending, top, new, gainers, spikes and traction lists. One row per token with totals across its Uniswap pools, token images, sort and filter icons on the column titles, and warning flags for suspect, thin and dumping pools. `/` searches from anywhere.
6. **Token page**: price, chart and trades from the token's pools, with a menu of all its pools. Quick buy and sell keys.
7. **Leaderboard**: traders and each of their agents on separate rows, ranked by return on sold coins after fees and gas. Only trades checked on Base count.
8. **PnL**: the terminal's calendar of daily results.

## How it works

- **Uniswap**: every trade goes through the Uniswap Trading API on Base with a 0.5% front-end fee. Routes avoid v4 hook pools.
- **Hedera**: on Hedera testnet, users trade on SaucerSwap from their own wallet. A chat can also propose a trade there; once the user approves, the agent's own account makes the trade within set limits. Agent decisions are written to Hedera Consensus Service topics. A Worker cron indexes them every 5 minutes.
- **Storage**: Cloudflare D1 holds users, plans, decisions, verified trades and the indexed Hedera entries. Trades are saved only after the receipt succeeds and the sender matches the user.
- **Login**: X login and wallets through Privy.
- **Market data**: GeckoTerminal, cached by the trenches Worker.

## Demo scope

- A user connects their chat over MCP, the chat proposes a trade, the user approves it, and it lands on the leaderboard.
- Keep it running: the chat checks the market on repeat and proposes trades.
- Token discovery and the token page with quick buy and sell.
- On Hedera testnet, the chat proposes a SaucerSwap trade, the user approves it, and the agent's account makes the trade.
- An agent's Hedera topic open on HashScan.

## Not in the demo

- Agents that run on their own model API keys.
- Copy-trading other people's agents.
- Limit orders.
- Payouts or rewards for top traders.

## Success

- Trades approved from at least three different chat apps.
- At least one user other than the builder trading through their chat.
- Every leaderboard trade verified on Base, and every agent decision traceable to a Hedera topic message.
