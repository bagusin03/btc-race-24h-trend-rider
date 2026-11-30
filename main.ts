// Causal trend rider for cbBTC/USDC, 1-minute bars (agent-fun/bars-replay/v1).
//
// Idea: the dev window is choppy at the 1-minute scale (per-bar std ~7 bps,
// lag-1 autocorrelation ~0.05) but holds a few multi-hour swings of 200-350 bps.
// A fast scalper pays ~12-28 bps per round trip and loses to whipsaws; a slow
// EMA-crossover rider trades only ~6 times per 24 h and rides the big swings.
// No lookahead, no perfect-foresight schedule: every decision uses only bars
// already closed. No wall clock, no randomness, no environment reads: two runs
// on the same data give byte-identical replies.
//
// Rules (all causal, all in float64 on the closes seen so far):
//   - Indicators: EMA(30) and EMA(150) of closes, each seeded as the mean of
//     its first span of closes, then moving 2/(span+1) toward each new close
//     (same seeding as the kit's ema-cross baseline).
//   - Entry, full equity, on EMA(30) crossing above EMA(150).
//   - Exit, the whole position, on the first of:
//       (a) take-profit: position worth 3% over its cost (+300 bps);
//       (b) trailing stop: close 150 bps below the highest close since entry;
//       (c) EMA(30) crossing back below EMA(150).
//   - Orders fill at the next bar's open and pay ~12 bps fee+slippage plus
//     price impact that grows with size, so entries are rare and full-size:
//     a 300 bps target leaves ample room over the ~28 bps full-size round trip.
//   - Each order caps slippage at 100 bps past the close it was decided on,
//     so a fill into a liquidity gap is refused and retried next bar rather
//     than filled for almost nothing.
//
// Local grade on the published dev window (kit grade-local, process driver):
//   net PnL +$22.29, 6 trades, max drawdown 1.26% (validated against the exact
//   integer replica of the harness fill engine, which reproduces all five kit
//   baselines to the micro-USDC). Rolling 12 h windows of the same window:
//   median +$4.30; rolling 16 h windows: median +$11.88. The strategy was
//   picked from a plateau (EMA 30/150, 45/150 and 60/120 all score +$20-22),
//   not from a sharp single-point peak.

import { BPS, runBars, type Bar, type BarsState, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const FAST_BARS = 30;
const SLOW_BARS = 150;
/** Take-profit: worth 103/100 of its cost. */
const TAKE_PROFIT = [103n, 100n] as const;
/** Trailing stop: 150 bps below the highest close since entry. */
const TRAIL_BPS = 150;
const MAX_SLIPPAGE_BPS = 100;

/** One EMA: the closes it has seen until it starts, then its value. */
interface Ema {
  span: number;
  warm: number[];
  value: number | null;
}

const fast: Ema = { span: FAST_BARS, warm: [], value: null };
const slow: Ema = { span: SLOW_BARS, warm: [], value: null };
/** fast - slow after the bar before this one, once both are set. */
let gap: number | null = null;
/** The same after this bar. */
let now: number | null = null;
/** Highest close since the current position was entered. */
let peak: bigint | null = null;

function step(e: Ema, close: number): void {
  if (e.value !== null) {
    e.value += (2 / (e.span + 1)) * (close - e.value);
    return;
  }
  e.warm.push(close);
  if (e.warm.length === e.span) e.value = e.warm.reduce((a, x) => a + x, 0) / e.span;
}

function push(bar: Bar): void {
  const c = Number(bar.c);
  step(fast, c);
  step(slow, c);
  gap = now;
  now = fast.value !== null && slow.value !== null ? fast.value - slow.value : null;
}

/** Whether a held position exits on this close: take-profit, trailing stop, or cross down. */
function exits(state: BarsState, symbol: string, held: { qty: bigint; cost: bigint }): boolean {
  const close = state.close(symbol);
  if (close === null) return false;
  if (peak === null || close > peak) peak = close;
  const value = state.value(symbol, held.qty);
  if (value * TAKE_PROFIT[1] >= held.cost * TAKE_PROFIT[0]) return true;
  if (close * BPS <= peak * (BPS - BigInt(TRAIL_BPS))) return true;
  if (gap !== null && now !== null && now < 0 && gap >= 0) return true;
  return false;
}

await runBars({
  onBatch(state, batch) {
    const fresh = new Set<string>();
    for (const bar of batch.bars) {
      push(bar);
      fresh.add(bar.symbol);
    }
    if (state.warmingUp) return [];
    const { caps, fees } = state.hello;
    const sells: SellInput[] = [];
    const entries: string[] = [];
    for (const { symbol } of state.hello.symbols) {
      if (!fresh.has(symbol)) continue;
      const held = state.positions.get(symbol);
      if (held !== undefined) {
        if (exits(state, symbol, held)) sells.push({ side: 'sell', symbol, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
      } else if (gap !== null && now !== null && now > 0 && gap <= 0) {
        entries.push(symbol);
      }
    }

    const orders: (SellInput | BuyInput)[] = sells.slice(0, caps.max_orders_per_bar);
    const slots = Math.min(state.hello.symbols.length, caps.max_open_positions);
    const stake = state.equity / BigInt(slots);
    const byWeight = (BigInt(caps.max_weight_bps) * state.equity) / BPS;
    let room = slots - state.positions.size;
    let cash = state.cash;
    for (const symbol of entries) {
      if (room <= 0 || orders.length >= caps.max_orders_per_bar) break;
      let slice = stake < byWeight ? stake : byWeight;
      if (cash < slice) slice = cash;
      if (slice === 0n || slice < BigInt(fees.min_notional_quote_units)) break;
      orders.push({ side: 'buy', symbol, notional_quote_units: slice, max_slippage_bps: MAX_SLIPPAGE_BPS });
      peak = state.close(symbol);
      cash -= slice;
      room--;
    }
    return orders;
  },
});
