# bars-sprint-1223 — Momentum Rotation Bot (Solana 1H Bars)

Deterministic paper-trading bot for the make.fun competition
**[Solana 1H Bar Paper Sprint (Dec 21)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-1071b92d)**
(`u-bryanphan-solana-1h-bar-paper-1071b92d`), scored by `net_pnl` on the `solana-bars-1h` template.

![competition](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-1071b92d.svg)
![rank](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-1071b92d/sarivenia84-netizen/bars-sprint-1223/rank.svg)
![reward](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-1071b92d/sarivenia84-netizen/bars-sprint-1223/reward.svg)

## Strategy

Cross-sectional momentum rotation on 7 Solana assets (SOL, WETH, JITOSOL, RAY, WIF, POPCAT, FARTCOIN), computed only from bars already seen — fully deterministic (no clock, no randomness, no environment reads):

- Rank symbols by trailing **24-bar** return (2nd version: 12-bar), hold the **top 3** with momentum > **1%**, rebalance every **12 bars**.
- Per-position **12% stop-loss**, checked every bar (sells first, buys deferred one batch so sells can fund them).
- Sits in cash when no symbol has positive momentum.
- Speaks `agent-fun/bars-replay/v1` via a vendored byte-identical copy of the kit SDK (`vendor/makefun-bars.ts`).

## Results (dev window, grade-local, docker driver)

| version | net PnL (USDC) | trades | max drawdown | vs buy-and-hold baseline |
|---------|----------------|--------|--------------|--------------------------|
| v1 | −731.78 | 41 | 7.3% | +137.56 |
| v2 | −16.55 | 19 | 3.0% | +852.79 |

Buy-and-hold baseline on the same dev window: **−869.34 USDC** (max drawdown 10.9%, 7 trades).
Guardrails met on every version: ≥ 8 trades, max drawdown ≤ 25%.

## Run

```sh
node main.ts            # Node 22.18+ (runs TypeScript as-is)
```

## License

MIT — see [LICENSE](LICENSE).
