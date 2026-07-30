# Configuration

Trenches keeps one config file. It holds endpoints and preferences, and it
never holds a key to your money — accounts are password-encrypted keystores and
there is no field for a seed phrase.

```
~/.config/trenches/config.json    what you decide: networks, RPC URLs, API keys
~/.trenches/                      what the app worked out: logs, themes, history
```

The split matters. The first is yours and worth carrying to another machine.
The second can be deleted at any time — you lose history, nothing else.

## Getting one

The installer writes a starter config. To write it yourself, or to find out
where it went:

```sh
trenches --init
```

That creates the config and the state directory, prints both paths, and stops.
It never overwrites a config that already exists.

It works as-is on public endpoints. You only need to edit it when you want your
own.

## Without leaving the app

Press **D** for the docs, then **e**. It asks for each endpoint in turn, one
chain at a time, and writes them for you. Esc stops without saving the rest.

This is the easier path, and it is why the fields below are worth understanding
rather than memorising.

## The fields that matter

**`rpc`** — where every request goes. One URL as a string, or several as a
list; either shape parses. All of them form one pool: requests go to whichever
answers fastest, a rate-limited endpoint is rested for exactly as long as its
reply says the window needs to reset, and log-heavy scans are steered to
endpoints that allow them. The defaults are public and rate limited; adding
one key-bearing URL to the list is the single biggest speed upgrade.

```json
{
  "name": "robinhood-mainnet",
  "chain_id": 4663,
  "rpc": [
    "https://rpc.mainnet.chain.robinhood.com/rpc",
    "https://robinhood-mainnet.g.alchemy.com/v2/YOUR_KEY"
  ]
}
```

The app is free, and the endpoints are your choice: bring your own RPC —
Alchemy, Helius, QuickNode and Ankr all work — or use one
[Trenches RPC](https://rpc.trenches.sh) key, which we highly recommend: free
at 10 requests a second with a paid plan for uncapped rates, covering every
chain and the websocket in one URL.

**Solana** wants a websocket too, because providers often serve WS on a
different host than HTTP. `ws` takes a string or a list, same as `rpc` — the
launch feed hops to the next entry when a socket drops. Solana has no chain
id — that is an EVM idea — so the field stays `null`.

```json
{
  "name": "solana-mainnet",
  "kind": "solana",
  "chain_id": null,
  "rpc": "https://mainnet.helius-rpc.com/?api-key=YOUR_KEY",
  "ws": "wss://ws.us.fluxrpc.com?key=YOUR_KEY"
}
```

**`rugcheck.api_key`** — optional. Risk scoring works without one; the key only
raises the rate limit.

Restart after editing. Nothing here is sent anywhere except to the endpoints you
name.

## Your editor can do this for you

Every config carries a `$schema` line pointing at
[trenches.sh/config.schema.json](https://trenches.sh/config.schema.json). Any
editor that understands JSON Schema will validate the file, complete field names
as you type, and tell you what each one is for.

```json
"$schema": "https://trenches.sh/config.schema.json"
```

## No seed phrases

There is no field for one, deliberately. Accounts are password-encrypted
keystores, shared with Foundry at `~/.foundry/keystores` — make or import them
in the app with **W**.

A config file gets backed up, synced between machines, and pasted into a bug
report by someone trying to be helpful. None of that should be able to cost you
your funds. A phrase written into this file is ignored, not honoured.

## Keeping keys off screen

Your config holds API keys, and a screenshot should not leak them. URLs are
stripped of their query string before anything is printed, which is where
providers put the key.

Session logs record addresses and amounts, never keys or passwords. Skim one
anyway before attaching it to anything.
