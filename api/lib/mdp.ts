import type { TradeLike, TraderStats } from "./traderStats";

// ---------------------------------------------------------------------------
// Markov Decision Process behavior model for a tracked trader.
//
// States discretize recent behavior; transitions are learned empirically from
// the trade sequence (Laplace-smoothed); rewards are the realized per-trade
// P&L; value iteration picks the action (FOLLOW / FOLLOW_HALF / SKIP) with the
// best expected reward. The learned policy is effectively a decision tree over
// behavior states.
// ---------------------------------------------------------------------------

export type Performance = "HOT" | "NEUTRAL" | "COLD";
export type SizeTrend = "SIZE_UP" | "FLAT" | "SIZE_DOWN";
export type BehaviorState = `${Performance}|${SizeTrend}`;
export type MdpAction = "FOLLOW" | "FOLLOW_HALF" | "SKIP";
export type Confidence = "LOW" | "MED" | "HIGH";

export const STATE_LIST: BehaviorState[] = (
  ["HOT", "NEUTRAL", "COLD"] as Performance[]
).flatMap((p) =>
  (["SIZE_UP", "FLAT", "SIZE_DOWN"] as SizeTrend[]).map((s) => `${p}|${s}` as BehaviorState),
);

const ACTION_WEIGHT: Record<MdpAction, number> = {
  FOLLOW: 1.0,
  FOLLOW_HALF: 0.5,
  SKIP: 0.0,
};

const GAMMA = 0.9;
const ITERATIONS = 50;
const SMOOTHING = 1; // Laplace pseudo-count per transition

export interface MdpResult {
  state: BehaviorState;
  action: MdpAction;
  /** Policy-weighted expected P&L of the trader's next trade (cents). */
  expectedPnlCents: number;
  confidence: Confidence;
  /** Total state transitions observed while learning. */
  transitions: number;
  /** Laplace-smoothed 9x9 transition matrix, rows sum to 1 (STATE_LIST order). */
  matrix: number[][];
  /** Mean realized P&L per state (cents), null for unvisited states. */
  stateMeans: (number | null)[];
}

function performanceOf(trades: TradeLike[]): Performance | null {
  const last5 = trades.slice(-5);
  if (last5.length < 3) return null;
  const winRate = last5.filter((t) => t.pnlCents > 0).length / last5.length;
  return winRate >= 0.6 ? "HOT" : winRate <= 0.4 ? "COLD" : "NEUTRAL";
}

function sizeTrendOf(trades: TradeLike[]): SizeTrend {
  if (trades.length < 20) return "FLAT";
  const recent = trades.slice(-10).reduce((a, t) => a + t.qty, 0) / 10;
  const prior = trades.slice(-20, -10).reduce((a, t) => a + t.qty, 0) / 10;
  if (prior <= 0) return "FLAT";
  const ratio = recent / prior;
  return ratio > 1.15 ? "SIZE_UP" : ratio < 0.85 ? "SIZE_DOWN" : "FLAT";
}

/** Behavior state that precedes trade at index `end` (trades before end). */
function stateAt(trades: TradeLike[], end: number): BehaviorState | null {
  const window = trades.slice(Math.max(0, end - 10), end);
  const perf = performanceOf(window);
  if (!perf) return null;
  return `${perf}|${sizeTrendOf(window)}`;
}

export function computeMdp(trades: TradeLike[]): MdpResult | null {
  const n = trades.length;
  // Need at least one full 10-trade window plus a trade inside it.
  if (n < 11) return null;

  // Assign the state that preceded each trade, then learn transitions
  // between consecutive states and reward each state with the trade P&L
  // realized right after entering it.
  const states: (BehaviorState | null)[] = trades.map((_, i) => stateAt(trades, i));
  const idx = new Map(STATE_LIST.map((s, i) => [s, i]));
  const counts = STATE_LIST.map(() => STATE_LIST.map(() => 0));
  const rewardSum = STATE_LIST.map(() => 0);
  const rewardN = STATE_LIST.map(() => 0);

  for (let i = 0; i < n; i++) {
    const s = states[i];
    if (!s) continue;
    const si = idx.get(s)!;
    rewardSum[si] += trades[i].pnlCents;
    rewardN[si] += 1;
    const next = states[i + 1];
    if (next) counts[si][idx.get(next)!] += 1;
  }

  const totalTransitions = counts.reduce((a, r) => a + r.reduce((x, y) => x + y, 0), 0);
  if (totalTransitions === 0) return null;

  const matrix = counts.map((row, i) => {
    const rowTotal = row.reduce((a, b) => a + b, 0);
    const denom = rowTotal + SMOOTHING * STATE_LIST.length;
    return row.map((c) => +( (c + SMOOTHING) / denom ).toFixed(6));
  });
  const stateMeans = STATE_LIST.map((_, i) =>
    rewardN[i] > 0 ? Math.round(rewardSum[i] / rewardN[i]) : null,
  );
  // Unvisited states get the global mean so value iteration still propagates.
  const globalMean = rewardN.some((c) => c > 0)
    ? rewardSum.reduce((a, v) => a + v, 0) / rewardN.reduce((a, v) => a + v, 0)
    : 0;
  const mu = stateMeans.map((m) => m ?? globalMean);

  // Value iteration: immediate reward = W(a) * expected next-state mean;
  // SKIP always yields 0.
  const V = STATE_LIST.map(() => 0);
  for (let it = 0; it < ITERATIONS; it++) {
    const next = STATE_LIST.map((_, s) => {
      let best = 0;
      for (const action of Object.keys(ACTION_WEIGHT) as MdpAction[]) {
        let v = 0;
        for (let sp = 0; sp < STATE_LIST.length; sp++) {
          v += matrix[s][sp] * (ACTION_WEIGHT[action] * mu[sp] + GAMMA * V[sp]);
        }
        best = Math.max(best, v);
      }
      return best;
    });
    V.splice(0, V.length, ...next);
  }

  const current = stateAt(trades, n) ?? `${performanceOf(trades.slice(-10)) ?? "NEUTRAL"}|FLAT`;
  const ci = idx.get(current)!;
  let action: MdpAction = "SKIP";
  let bestVal = -Infinity;
  for (const a of Object.keys(ACTION_WEIGHT) as MdpAction[]) {
    let v = 0;
    for (let sp = 0; sp < STATE_LIST.length; sp++) {
      v += matrix[ci][sp] * (ACTION_WEIGHT[a] * mu[sp] + GAMMA * V[sp]);
    }
    if (v > bestVal) {
      bestVal = v;
      action = a;
    }
  }

  const expectedPnlCents = Math.round(
    STATE_LIST.reduce((acc, _, sp) => acc + matrix[ci][sp] * ACTION_WEIGHT[action] * mu[sp], 0),
  );
  const confidence: Confidence =
    totalTransitions < 20 ? "LOW" : totalTransitions < 60 ? "MED" : "HIGH";

  return {
    state: current,
    action,
    expectedPnlCents,
    confidence,
    transitions: totalTransitions,
    matrix,
    stateMeans,
  };
}

// ---------------------------------------------------------------------------
// Aggregate signal for the Schwab agent.
// ---------------------------------------------------------------------------

export type SignalAction = "BOOST" | "NEUTRAL" | "DAMPEN";

export interface TraderSignalEntry {
  slug: string;
  name: string;
  modelRank: number;
  state: BehaviorState;
  action: MdpAction;
  expectedPnlCents: number;
  confidence: Confidence;
}

export interface SignalPayload {
  action: SignalAction;
  multiplier: number;
  generatedAt: string;
  traders: TraderSignalEntry[];
}

const CONFIDENCE_WEIGHT: Record<Confidence, number> = {
  LOW: 0.3,
  MED: 0.6,
  HIGH: 1.0,
};

/** Expected cents at which the signal saturates its full ±0.5 swing. */
const SATURATION_CENTS = 100_000;

export function aggregateSignal(
  entries: TraderSignalEntry[],
  statsBySlug: Map<string, TraderStats>,
): SignalPayload {
  let weighted = 0;
  let weight = 0;
  for (const e of entries) {
    // A trader sitting at zero trades contributes nothing.
    if ((statsBySlug.get(e.slug)?.totalTrades ?? 0) === 0) continue;
    const w = CONFIDENCE_WEIGHT[e.confidence];
    weighted += w * e.expectedPnlCents;
    weight += w;
  }
  const avg = weight > 0 ? weighted / weight : 0;
  const multiplier = Math.min(
    1.5,
    Math.max(0.5, +(1 + avg / SATURATION_CENTS).toFixed(3)),
  );
  const action: SignalAction =
    multiplier >= 1.15 ? "BOOST" : multiplier <= 0.85 ? "DAMPEN" : "NEUTRAL";
  return { action, multiplier, generatedAt: new Date().toISOString(), traders: entries };
}
