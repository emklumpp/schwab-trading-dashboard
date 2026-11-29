// ---------------------------------------------------------------------------
// Per-trader statistics computed from the trade log (trader_trades).
// Single source of truth for the routes, the MDP model, and the UI.
// ---------------------------------------------------------------------------

export interface TradeLike {
  pnlCents: number;
  qty: number;
}

export interface TraderStats {
  totalTrades: number;
  wins: number;
  losses: number;
  winRatePct: number | null;
  avgWinCents: number | null;
  avgLossCents: number | null;
  profitFactor: number | null;
  expectancyCents: number | null;
  /** Current streak: +n consecutive wins, -n consecutive losses, 0 = none. */
  streak: number;
  /** Win rate over the 5 most recent trades (null when < 3 trades). */
  trailing5WinRatePct: number | null;
  sizeTrend: "SIZE_UP" | "FLAT" | "SIZE_DOWN" | null;
}

export function computeStats(trades: TradeLike[]): TraderStats {
  const n = trades.length;
  if (n === 0) {
    return {
      totalTrades: 0,
      wins: 0,
      losses: 0,
      winRatePct: null,
      avgWinCents: null,
      avgLossCents: null,
      profitFactor: null,
      expectancyCents: null,
      streak: 0,
      trailing5WinRatePct: null,
      sizeTrend: null,
    };
  }

  const wins = trades.filter((t) => t.pnlCents > 0);
  const losses = trades.filter((t) => t.pnlCents < 0);
  const grossWins = wins.reduce((a, t) => a + t.pnlCents, 0);
  const grossLosses = Math.abs(losses.reduce((a, t) => a + t.pnlCents, 0));
  const totalPnl = trades.reduce((a, t) => a + t.pnlCents, 0);

  let streak = 0;
  for (let i = n - 1; i >= 0; i--) {
    const sign = Math.sign(trades[i].pnlCents);
    if (sign === 0) continue;
    if (streak === 0) streak = sign;
    else if (Math.sign(streak) === sign) streak += sign;
    else break;
  }

  const last5 = trades.slice(-5);
  const trailing5WinRatePct =
    last5.length >= 3
      ? Math.round(
          (last5.filter((t) => t.pnlCents > 0).length / last5.length) * 100,
        )
      : null;

  let sizeTrend: TraderStats["sizeTrend"] = null;
  if (n >= 20) {
    const recent = trades.slice(-10).reduce((a, t) => a + t.qty, 0) / 10;
    const prior = trades.slice(-20, -10).reduce((a, t) => a + t.qty, 0) / 10;
    if (prior > 0) {
      const ratio = recent / prior;
      sizeTrend = ratio > 1.15 ? "SIZE_UP" : ratio < 0.85 ? "SIZE_DOWN" : "FLAT";
    }
  }

  return {
    totalTrades: n,
    wins: wins.length,
    losses: losses.length,
    winRatePct: Math.round((wins.length / n) * 100),
    avgWinCents: wins.length > 0 ? Math.round(grossWins / wins.length) : null,
    avgLossCents: losses.length > 0 ? Math.round(grossLosses / losses.length) : null,
    profitFactor: grossLosses > 0 ? +(grossWins / grossLosses).toFixed(2) : null,
    expectancyCents: Math.round(totalPnl / n),
    streak,
    trailing5WinRatePct,
    sizeTrend,
  };
}
