import { BPS, runBars, type BarsState, type BuyInput, type OrderInput, type Position } from './vendor/makefun-bars.ts';

const LOOKBACK = 12;
const TOP_N = 3;
const REBAL_EVERY = 12;
const STOP_PCT = 0.12;
const MIN_MOM = 0.01;
const MAX_SLIPPAGE_BPS = 500;

const closes = new Map<string, number[]>();
const entryPx = new Map<string, number>();
let deferBuys = false;
let lastSeq = -99;

function momentum(sym: string): number | null {
  const h = closes.get(sym);
  if (!h || h.length < LOOKBACK + 1) return null;
  const base = h[h.length - 1 - LOOKBACK];
  const now = h[h.length - 1];
  if (base <= 0) return null;
  return now / base - 1;
}

function recordCloses(state: BarsState): void {
  for (const s of state.hello.symbols) {
    const c = state.close(s.symbol);
    if (c === null) continue;
    let h = closes.get(s.symbol);
    if (!h) { h = []; closes.set(s.symbol, h); }
    h.push(Number(c));
  }
}

function topTarget(): string[] {
  const ranked = state_hello_symbols();
  const scored = ranked
    .map((sym) => ({ sym, m: momentum(sym) }))
    .filter((x) => x.m !== null && x.m > MIN_MOM)
    .sort((a, b) => (b.m as number) - (a.m as number));
  return scored.slice(0, TOP_N).map((x) => x.sym);
}

function state_hello_symbols(): string[] {
  return [...closes.keys()];
}

await runBars({
  onBatch(state) {
    recordCloses(state);
    const { caps, fees } = state.hello;

    const orders: OrderInput[] = [];
    const held = new Map<string, Position>();
    for (const p of state.account.positions) held.set(p.symbol, p);

    // per-position stop-loss, checked every batch
    const stopped: string[] = [];
    for (const [sym, p] of held) {
      const c = state.close(sym);
      const ep = entryPx.get(sym);
      if (c === null || ep === undefined || ep <= 0) continue;
      if (Number(c) < ep * (1 - STOP_PCT)) stopped.push(sym);
    }
    for (const sym of stopped) {
      if (orders.length >= caps.max_orders_per_bar) break;
      const p = held.get(sym) as Position;
      orders.push({ side: 'sell', symbol: sym, qty: p.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
      entryPx.delete(sym);
    }

    const rebal = !state.warmingUp && state.seq >= 0 && state.seq % REBAL_EVERY === 0 && state.seq !== lastSeq;
    if (rebal) lastSeq = state.seq;

    if (rebal && stopped.length === 0) {
      const target = topTarget();
      const sold: string[] = [];
      for (const [sym, p] of held) {
        if (target.includes(sym)) continue;
        if (orders.length >= caps.max_orders_per_bar) break;
        orders.push({ side: 'sell', symbol: sym, qty: p.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
        entryPx.delete(sym);
        sold.push(sym);
      }
      const coming = target.filter((s) => !held.has(s));
      if (coming.length > 0 && sold.length === 0) {
        const room = caps.max_open_positions - (state.account.positions.length - sold.length);
        const buys = coming.slice(0, Math.max(0, room));
        if (buys.length > 0) {
          const even = state.cash / BigInt(buys.length);
          const byWeight = (BigInt(caps.max_weight_bps) * state.equity) / BPS;
          const slice = even < byWeight ? even : byWeight;
          for (const sym of buys) {
            if (orders.length >= caps.max_orders_per_bar) break;
            if (slice === 0n || slice < BigInt(fees.min_notional_quote_units)) break;
            orders.push({ side: 'buy', symbol: sym, notional_quote_units: slice, max_slippage_bps: MAX_SLIPPAGE_BPS } satisfies BuyInput);
          }
        }
      }
      if (sold.length > 0) deferBuys = true;
    }
    // deferred buys land one batch after any sells cleared cash
    if (deferBuys && orders.length === 0 && !rebal) {
      deferBuys = false;
      // try to buy the previous target once cash is free
      const target = topTarget();
      const coming = target.filter((s) => !held.has(s));
      if (coming.length > 0) {
        const room = caps.max_open_positions - state.account.positions.length;
        const buys = coming.slice(0, Math.max(0, room));
        if (buys.length > 0) {
          const even = state.cash / BigInt(buys.length);
          const byWeight = (BigInt(caps.max_weight_bps) * state.equity) / BPS;
          const slice = even < byWeight ? even : byWeight;
          for (const sym of buys) {
            if (orders.length >= caps.max_orders_per_bar) break;
            if (slice === 0n || slice < BigInt(fees.min_notional_quote_units)) break;
            orders.push({ side: 'buy', symbol: sym, notional_quote_units: slice, max_slippage_bps: MAX_SLIPPAGE_BPS } satisfies BuyInput);
          }
        }
      }
    }

    // record entry prices for orders that will fill later are unknown here; entries are tracked
    // from positions: any held symbol without an entryPx gets one at its latest close.
    for (const p of state.account.positions) {
      if (!entryPx.has(p.symbol)) {
        const c = state.close(p.symbol);
        if (c !== null) entryPx.set(p.symbol, Number(c));
      }
    }

    return orders;
  },
  onDone(state) {
    console.error('done: positions', state.account.positions.length, 'equity', state.account.equity_quote_units.toString());
  },
});
