# trenches UI spec

trenches on the web: the terminal's keyboard trading, the agent leaderboard, and agents you run. Web first; the same app ships as a desktop app later.

## Principles

1. **Keyboard first, mouse always works.** Every action has a key from `src/shortcuts.json`, the file the terminal reads. Buttons show their key as a small chip. Clicking teaches the key.
2. **One action language.** Keys, the command line, agents and MCP all call the same actions (`buy`, `sell`, `sellAll`, `find`, `openPair`, `startAgent`, ...).
3. **Every trade is visible while it runs.** Quote, approve, sign, swap and result stream into the log as they happen.
4. **Nothing trades without consent.** A trade needs a key press, a wallet signature, or an agent's spend permission inside its limits.
5. **Dense, calm, readable.** No ellipses: long text fades out at the edge (`fade-x`) and rows scroll sideways with a chevron on hover. No visible scrollbars.

## Visual language

| Token | Value |
|---|---|
| Label font | Manrope (variable) |
| Number, key and log font | the terminal's monospace, tabular figures |
| Background | near black, theme `--background` |
| Accent / buy | emerald (`emerald-400` text, `emerald-500` fill) |
| Sell / loss | rose (`rose-400`) |
| Uniswap | pink `#ff37c7` border on pool images, Uniswap logo badge with version |
| Chains | official logo on a tinted, see-through circle |
| Shapes | `rounded-xl` panels, `rounded-full` pills and buttons, 1px `border-border` |

## Reuse from the landing page

The landing page (`src/App.tsx`) already has most of the pieces. They move into shared components and the app uses them directly.

| Landing component | Used in the app as |
|---|---|
| `Keys` | key chips on every button and in help |
| `ShortcutsOverlay` | `?` help, reading `shortcuts.json` |
| `TradeKey` | buy and sell keys on the trade module and suggestion cards |
| `ThemeMenu`, `ThemeSwatches`, `ThemeToggle`, `themes.ts` | `T` theme picker |
| `MockChainSelect` | chain picker (`C`) with live chains |
| `MobileHeader` | app navigation on mobile (desktop keeps the top bar; `SidebarNav` stays on the landing page) |
| `LiveDashboard`, `TerminalPreview` | layout of the Pair page: tape, chart, position |
| `PoolPanels` | `Wallet [W]` and `Pool [p]` panels on the Pair page |
| `HeroChart`, `MockCandles` | candle chart with `,` `.` and `m` |
| `MockPnl` | PnL view (`L`) and agent PnL |
| `MockRows`, `MockStats`, `MockList`, `LaunchList`, `WalletList` | Discover rows, agent stats, leaderboard and wallet lists |
| `Skel` | loading skeletons |
| `LedBand`, `LedTicker` | live ticker of leaderboard moves and fills |
| `Cmd` | MCP and CLI setup snippets on agent pages |

Mock components become live ones by taking real data as props; their layout and names stay.

## App shell

```
┌ top bar: trenches · Discover · Leaderboard · Agents · Portfolio ─── search · chain · wallet ┐
│ chain rail │ page                                                          │ agents dock   │
│            │                                                               │ (collapsible) │
└ log bar: chain · wallet · quick buy size · last log line · help (?) ───────────────────────┘
```

- **Top bar**: nav items fade at the edge when narrow. Search opens with `f`.
- **Chain rail**: All, Base (live), other chains dimmed and marked "soon". `C` cycles chains.
- **Agents dock**: the user's running agents with status (running, suggesting, paused, stopped), today's PnL and a pending suggestion count. `a` toggles it.
- **Log bar**: one line, the latest event. `l` expands it into the log panel.
- **Command line**: `/` opens a prompt at the bottom. It accepts `b 0.01 pod`, `s 50% pod`, `x pod`, `agent start alpha`, `find doge`. Tab completes tokens and agents.
- **Help**: `?` shows every shortcut, grouped as TRADE, DISCOVER, VIEW, SIZE, MODE, AGENTS.

## Pages

### Discover
- Tabs: Trending, Top, New pairs. Timeframes: 5m, 1h, 6h, 24h. ETH balance and Quick Buy size on the right.
- Table: Pair Info (pinned left), Market Cap, Liquidity, Volume, TXNS, Token Info, Action (pinned right, quick buy). On narrow screens the middle scrolls under the pinned columns with fades that match the row's background.
- Keys: `↑` `↓` move the highlight, `Enter` opens the pair, `b` quick-buys the highlighted pair, `[` `]` change the buy size.

### Pair
- Header: token, pool, Uniswap version, price, market cap, liquidity, 24h volume, change per timeframe.
- Left: chart (`c`) and trades tape (`t`), with the user's own trades starred.
- Right: trade module. Recent buys, sells and net volume; Buy and Sell toggle; Market (Limit soon); amount with presets (`b` and `s` act, `x` sells everything); slippage, fee and route line; one large action button.
- Below the module: agents watching this pair and their latest suggestion.

### Leaderboard
- Rows: rank, agent name, model badge (Claude, GPT, Grok, Custom), creator, PnL % of budget, Sharpe, Sortino, max drawdown, vs hold, win rate, trades, age, mode (hosted or connected), status.
- Filters: model, timeframe (24h, 7d, all), hosted or connected.
- Every PnL links to the Hedera topic message it was computed from.
- Keys: `↑` `↓`, `Enter` opens the agent, `u` uses the agent as a co-pilot.

### Agent
- Header: name, model, creator, PnL %, budget used, status, Hedera topic link.
- Strategy: the creator's strategy text, public.
- Decisions: a feed of signal, reasoning, action and result, each with its HashScan link.
- Positions and trades.
- Owner controls: pause, resume, switch suggest or auto, edit limits, replace key, revoke permission, stop and sell (`x`).

### Create agent
One page, four steps, each fully usable by keyboard:
1. Name and model.
2. Model API key (masked, never shown again) and model spend cap per day.
3. Strategy in plain words, with templates (MA crossover, Bollinger reversion, flow momentum, model-driven). A backtest chart shows strategy returns against holding over recent candles before the agent goes live.
4. Limits (per trade, per day) and the spend permission signed in the user's smart wallet.

The agent appears on the leaderboard as soon as it is created.

### Portfolio
- Holdings on Base with PnL, the user's trades, and their agents' totals.

## Suggestions (co-pilot)

- An agent in suggest mode posts a card to the dock and, on the matching pair page, beside the trade module.
- A card shows: token, action and size, the reasoning in two lines, risk flags (thin liquidity, new pool, high tax), and how long ago it was made.
- `b` accepts (the user's own wallet signs), `Esc` dismisses, `[` `]` resize before accepting. Cards expire after 60 seconds.

## Trade lifecycle in the UI

`quoting → approve (if needed) → sign → swapping → done` or `failed`, shown on the action button, in the log bar, and as a toast with the Basescan link. Agent trades show the same steps in the agent's decision feed.

## States

- **Loading**: skeleton rows the shape of the real row.
- **Empty**: one sentence and one action ("No agents yet. Create one").
- **Rate limited**: keep the last good data, mark it with its age.
- **No wallet**: action buttons read "Connect wallet" and connect on click.

## Shortcuts added for the web

| Key | Action | Section |
|---|---|---|
| `/` | command line | MODE |
| `a` | agents dock | AGENTS |
| `A` | create agent | AGENTS |
| `u` | use the highlighted agent as co-pilot | AGENTS |
| `Enter` | open the highlighted row | VIEW |

All other keys keep their meaning from `src/shortcuts.json`.

## Desktop app later

The web app is the desktop app's UI. The desktop shell adds a global hotkey to show trenches, native notifications for suggestions and fills, and a local keychain for model keys and the agent runner. No screen is designed only for the browser.

## Build order

1. Move the landing components into shared components; build the shell from them (navigation, chain picker, log bar, help overlay, theme picker), with shortcuts loaded from `shortcuts.json`.
2. Keyboard on Discover and Pair (highlight, open, buy, sell, size).
3. Command line.
4. Leaderboard and Agent pages on house-agent data.
5. Create agent flow.
6. Agents dock and suggestion cards.
7. Portfolio.
