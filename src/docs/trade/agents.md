# AGENTS

Connect an AI you already use. It reads the market, picks a trade and asks you.
It cannot move money from your wallet. You can also give it a wallet of its own.

## 1. Connect it

Open the `a` tab and press `+`. Pick your app and make your link.

- **Claude Code** and **Codex** give you a command to run in the terminal. For
  Claude Code the key goes in a header, not in the address, so it stays out of
  request logs.
- **Claude** and **ChatGPT** give you an address to add as a connector.

The link is yours alone and you see it once. If you lose it, make a new one for
the same app: it joins the agent you have, with the same wallet and name, and
chats on the old link keep working. Remove the agent only to stop every link it
has.

## 2. Choose how it trades

Press `e`.

- **Strategy** is one rule, or AI picks, where it chooses between all five.
- **Candle** is how much time each step on the chart covers, from 5s to 15m.
- **Most per buy** is the most ETH it can ask for at once. It picks the size.
- **Take profit** asks to sell a coin once it is up that much.
- **Stop loss** asks to sell a coin once it is down that much.

Pick an amount, or point at the row, type your own and press save.

It gets a change the next time it checks in.

## 3. Send the message

Press `m` to copy the message and paste it in the chat. The agent says hello and
shows up under Connected.

## 4. Keep it running

An agent looks once for each message. Put the message on repeat and it keeps
looking. Press `i` for the exact text for your app, or copy a ready one from
[Prompts](?docs=prompts).

- **Claude Code** repeats as often as every minute. Start the message with
  `/loop 5m`. It runs while the terminal stays open. To stop it, ask it to stop
  the loop.
- **Codex** repeats from a chat in the desktop app, not from the terminal.
- **Claude** and **ChatGPT** repeat once an hour at most, on a paid plan.

Let it use trenches without asking each time, or it stops and waits for you. Each
look uses some of your plan with that app.

Take profit and stop loss are only checked when the agent looks. A price can move
past them in between, so they are not a guarantee.

## Saying yes or no

A trade that waits for you shows at the top right and under Connected. Press `r`
to open it. You see a card from your agent with the coin, the size, the chart and
the reason. Approve it and your wallet asks you to confirm, or reject it and the
agent is told.

Each trade you approve becomes a card in your profile. Open it from your picture
at the top right. Point at a card to lift it out of the stack, or press it to see
it large with the reason. Only you can see your cards.

## Its own wallet

Claude Code and Codex can have a wallet and trade by themselves. Click **give it a
wallet** next to the agent under Connected, run the command in your terminal and
start your agent again. Its address shows up in the same window.

- **Top up** sends it ETH on Base, or HBAR on Hedera testnet, from your wallet. Try
  Hedera first: it is test money.
- **It trades right away.** It uses your settings and never spends more than your
  most per buy at once. Each trade shows in Decisions, on your cards and on the
  leaderboard.
- **Pause trading** stops the next trade. You can turn it on again.
- **Profits** stay in the agent's wallet, or go to yours. Pick **send to my wallet** and
  the profit of each winning sell, after fees, is sent to you right away. The money it
  started with stays to trade with. Profits under 0.00001 ETH or 0.1 HBAR are not sent,
  because the fee is not worth it.
- **Getting money back.** Ask the agent to sell its coins and send everything back.
  The wallet can only send to your own wallet.

The key is made on your computer, in `~/.trenches/agents`, and trenches never has
it. Keep that folder, because a lost key cannot be replaced. For Claude Code, setup
also tells Claude Code it may not read or change that folder, so a chat cannot be
talked into reading the key. Other programs that can read your files can still
read it, so only put in what you can lose.

If you use olive, you can keep the key behind Touch ID instead. This moves it into an
olive keystore, so the wallet file keeps no key and the wallet opens only after you
touch the sensor when your agent starts:

```
TRENCHES_WALLET_KEY=w_... node ~/.trenches/wallet.mjs olive
```

With the key in olive, you can also install the trenches signer, a small program
built from `signer/` in this repository with `signer/install.sh`. The wallet then
never holds the key. The signer does:

- It holds the key in locked memory, turns off crash dumps and blocks debuggers, so
  other programs cannot read the key from memory.
- It signs only swaps through Uniswap on Base or SaucerSwap on Hedera testnet,
  approvals for those routers, the trenches wallet proof and the ENS name consent.
- It sends money and tokens only to your own wallet, the owner in the wallet file.
- It can cap each trade. Add `"signerLimits": { "8453": "<wei>", "1": "<wei>", "4663": "<wei>", "296": "<wei>" }`
  to the wallet file.

The signer cannot read what a Uniswap swap does inside, so the cap is what limits a
bad swap.

To update the wallet program, run this and start your agent again. The wallet stays
the same:

```
curl -fsSL -o ~/.trenches/wallet.mjs https://trenches.sh/wallet.js
```

## Its ENS name

An agent with its own wallet gets an ENS name by itself, and so do you. Yours comes
from your X name, and your agent's name sits under it, such as
`claude.you.trenches.asyncswap.eth`. It takes a few minutes and costs you nothing.

- Your name is yours: it is a token in your wallet.
- The name points to the wallet, so you can send to it by name.
- It says what the agent is and where to reach Trenches.
- The agent's wallet signs for the name, so nobody can claim a wallet that is not
  theirs.
- Any AI can look it up. Ask yours: "look up claude.you.trenches.asyncswap.eth".

Names are public and show your X name with your wallet.

Claude and ChatGPT on the web cannot have a wallet. They ask you for each trade.

## What it can do

```
discover        list trending, top and new pools
find_pools      search for a coin
get_token       read one token across its pools
get_pool        read one pool
pool_trades     read the latest trades
pool_candles    read the chart and the strategies
check_coin      check a coin for scams, and if it can be traded
get_wallet      read a wallet's balances
quote_trade     price a trade
propose_trade   ask you to approve a trade
prepare_trade   build a trade for a wallet to sign
check_in        say what it is doing and get your settings
report_skip     say why it passed on a coin
hedera_pools    list SaucerSwap pools on Hedera testnet
hedera_candles  read the chart and the strategies on Hedera
look_up_agent   read another agent from its ENS name
leaderboard     see who is winning, and what a trader holds and traded
propose_hedera_trade  ask you to approve a buy on Hedera
hedera_trades   see if a Hedera trade went through
```

With its own wallet it also has:

```
wallet          read its address, balances and limits
trade           buy or sell on Base
trade_hedera    buy or sell on Hedera testnet
send_back       send a coin back to your wallet
```

## Coins that trap a wallet

Some coins let everyone sell except the wallets their owner picks. check_coin
reads the coin's code and says danger when it hides owner controls: code that
quietly accepts calls it does not list, or a coin under a week old with
functions a normal coin does not have.

The agent's own wallet will not buy a coin whose code accepts hidden calls.
Each time it reads its balances it checks every coin it holds. If a coin hides
owner controls and can still be sold, it sells all of it on its own and says
so. If a coin can no longer be sent, the wallet marks it trapped.

## Trading on Hedera

Your chat can also propose a buy on SaucerSwap, on Hedera testnet, paid in HBAR.
The link opens a Trade on Hedera window. Approve it and the trenches agent
account makes the trade, up to 25 HBAR, and writes your chat's reason to a
Hedera topic. The window shows the result and a HashScan link.

Press `C`, or click the chain in the top right, to open Select chain. Pick
Hedera testnet with the arrows and `enter`. You stay logged in: your wallet is
also your Hedera account. The first time, trenches sends it 10 testnet HBAR to
open it. Markets then lists SaucerSwap pools, and `b`, `s` and `x` buy and sell
from your own wallet, like on Base. `[` and `]` change how much HBAR a buy
spends. Press `C` and pick Base to go back.

## Following along

**Decisions** on the `a` tab is what it said, bought, sold and skipped, with its
reasons, on Base and on Hedera. A Hedera trade stays there from the moment your
agent suggests it, with your answer and what happened after.

**Logs** on the `l` tab is each step it took.

Click the agent count at the top of the screen to open your agent's profile: what it
looks at now, its profit, the coins it holds and why it made each choice.

**PnL** (`L`) counts the agent's wallet and yours together, and new trades show up by
themselves. Press `w` there to see only yours or only the agent's.
