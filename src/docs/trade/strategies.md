# STRATEGIES

A strategy is a rule that says **in** or **out** of a coin. It looks only at past
prices.

## The five rules

- **SMA 15/50** is in when the average of the last 15 candles is above the
  average of the last 50, and the 50 is rising. It is the quickest of the three
  averages.
- **SMA 50/100** is the same idea with slower averages. It trades less.
- **EMA 50/100** is SMA 50/100 with more weight on recent candles.
- **Bollinger 20** is in when the price drops below its usual range, and out when
  it goes above it.
- **CRT**, candle range theory, is in after a failed drop. A candle dips below the
  low before it and closes back above it, then the price jumps up and leaves a gap
  within 5 candles. It is out at the high before the dip, or on a close below the
  dip. It waits for the gap, so it trades rarely and often shows no trades.

## Reading the box

- **Now** is what the rule says at this moment.
- **Return** is what the rule made over the candles on the chart.
- **Buy and hold** is what you would have made by buying at the start and waiting.
- **Wins** is how many of its trades made money.
- **Drawdown** is the biggest fall along the way.

The small triangles are the test's trades. The squares with `B` and `S` are yours.

## On Hedera

The same five rules run on 1 hour candles over the last two weeks, because
Hedera testnet trades less often. An hour without a trade keeps the last price.

## What the test leaves out

It takes 0.5% for each buy and each sell. It does not count price impact or gas.
It covers a few hours on a short candle, so one good result says little about the
next one.
