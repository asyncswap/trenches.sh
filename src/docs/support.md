# SUPPORT

Trenches is built in the open — the terminal that holds your keys is code you
can read. Here is how to get help, and how to help back.

## Report a bug

Bugs are the point of a beta. Open an issue with:

- The build you were running — it is in the bottom-right corner of the
  dashboard, and `trenches --version` prints it.
- What you expected, and what happened instead.
- The session log, if it is relevant — `~/.trenches/` keeps one per session.

File it at [github.com/asyncswap/trenches/issues](https://github.com/asyncswap/trenches/issues).

## Contribute

The source is AGPL-3.0 and public. Pull requests are welcome — the same
repository, the same issues page. If you are unsure whether something is worth
building, open an issue first and ask; a ten-minute conversation beats a
thousand-line surprise.

## Follow along

Releases, changes and the occasional chart worth staring at:
[@msakiart on X](https://x.com/msakiart).

## Trenches RPC — the hosted endpoint

For the trader who never wants to scramble around collecting API keys
again: **one key covers everything the terminal will ever need** — every
chain, every websocket, every provider, already pooled and tuned. The app is
free and stays free; Pro is the key.

- **Two providers at once.** Every request has Helius *and* Alchemy behind
  it, with fastest-first failover — one provider's bad hour is invisible,
  and nobody rate-limits you mid-launch.
- **Both chains, websockets included.** Solana RPC + the pump.fun
  subscription feed + Robinhood Chain, behind one URL you paste into `e`.
- **Free tier**: 10 requests/second, self-served at
  [rpc.trenches.sh](https://rpc.trenches.sh) — enough to run the terminal.
- **Pro**: $119/month, 10M requests included, then $5 per million. Uncapped
  rate, and every subscription upgrades the pool for everyone on it.

The terminal is the fastest UI in the trenches, and it rides free — Pro is
how it stays that way. Sign in at [rpc.trenches.sh](https://rpc.trenches.sh).
