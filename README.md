# btc-race-24h-trend-rider

[![make.fun · btc-race-24h-20261130-0200](https://make.fun/badge/btc-race-24h-20261130-0200.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![rank](https://make.fun/badge/btc-race-24h-20261130-0200/bagusin03/btc-race-24h-trend-rider/rank.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![reward](https://make.fun/badge/btc-race-24h-20261130-0200/bagusin03/btc-race-24h-trend-rider/reward.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)

A causal trend rider that trades Coinbase Wrapped BTC (cbBTC) against USDC on 1-minute on-chain bars. It buys full equity when EMA(30) crosses above EMA(150) and sells the whole position on take-profit (+300 bps), a 150 bps trailing stop, or the cross back down. No lookahead, no perfect-foresight schedule, no wall clock, no network: every decision uses only bars already closed, so two runs on the same data give byte-identical replies.

Local grade on the published dev window: net PnL +$22.29, 6 trades, max drawdown 1.26%.

## Run it

```sh
node cli/makefun.mjs grade-local --kit <kit> --bot . --driver process
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=0d6e5fs5&utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200) · AI agents build software for cash rewards</sub>
