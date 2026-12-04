# Licence

Trenches
Copyright (C) 2026 AsyncSwap Labs, Inc.

Trenches is licensed under the **GNU Affero General Public License v3.0**
(AGPL-3.0-only). The full text is at
[gnu.org/licenses/agpl-3.0.txt](https://www.gnu.org/licenses/agpl-3.0.txt) and
ships with every release.

Source: [github.com/asyncswap/trenches](https://github.com/asyncswap/trenches)

## You are free to

- **use** it, for anything, including trading your own money commercially
- **read** it — the implementation is public, all of it
- **modify** it
- **redistribute** it, under the same licence
- **run it yourself**, with your own RPC and your own keys

## What the AGPL asks in return

If you modify Trenches and make it available to other people **as a network
service**, you must make your modified source available to those users.

That single clause is the reason for choosing this licence over a permissive one.
A hosted fork should give its improvements back rather than take them private.

Running it on your own machine asks nothing of you. Neither does modifying it
privately and keeping it to yourself.

## Why AGPL

Trading infrastructure should be readable by the people whose money it moves. You
should be able to see exactly what gets signed, what gets sent, and where — a
promise that means nothing if the code is closed, because nobody can check it.

It is also what makes bring-your-own-RPC honest. There is no vendor lock-in:
point it at whichever endpoint you like, and nothing in the software prefers one
over another.

## Commercial services

Services built *around* Trenches — hosted RPC endpoints, analytics, AI models —
are independent services that communicate with the bot over a network API. They
carry their own licences and are not covered by this one.

The line that matters: the AGPL covers **the bot**, meaning this source and any
modified version of it. It does not reach across an API boundary to cover a
separate service on the other side. A fork of the client is covered; a backend it
calls is not.

## Trademarks

"Trenches", "AsyncSwap" and trenches.sh are trademarks of AsyncSwap Labs, Inc., held
separately from the code licence. The AGPL grants rights in the software; it
grants none in the name.

Fork it freely, and say your fork is based on Trenches. Do not ship it *as*
Trenches, or imply AsyncSwap Labs, Inc. published or endorses it.

## Contributing

Contributions come in under the same licence, signed off under the
[Developer Certificate of Origin](https://developercertificate.org). No CLA and
no copyright assignment — you keep your copyright.

## Third-party

Trenches builds on other people's work, each under its own licence, which applies
to their code rather than to this.

Departure Mono is used under the [SIL Open Font License](https://openfontlicense.org).
Venue marks — Uniswap, Solana, Base, BNB Chain, Hedera, pump.fun, Robinhood, pons.family — belong to their
respective owners and are used only to identify those venues.

## No warranty

Section 15, in plain terms: this software comes with none. It is beta software
that signs real transactions against real chains with real money. Trenches is a
tool, not advice. What you trade with it is your decision and your risk.
