import { and, asc, eq, gte } from "drizzle-orm";
import { getDb } from "../queries/connection";
import { traderTrades, traders } from "@db/schema";

// ---------------------------------------------------------------------------
// Simulated trade-history generator for the YouTube-trader tracker.
//
// Stands in for the real YouTube recap ingest (phase 2). Deterministic per
// (trader slug, calendar day) so reloads are stable. Each trader-day is drawn
// from a hidden regime (AGGRESSIVE / NORMAL / DEFENSIVE) that persists day to
// day — the regime drives win rate, position size, and trade count, which gives
// the MDP behavior model real structure to learn.
// ---------------------------------------------------------------------------

const UNDERLYINGS = [
  "SPY", "QQQ", "TSLA", "NVDA", "AAPL", "AMD", "META", "MSFT", "AMZN", "SOFI",
];

// Bias each trader toward the ticker the dashboard already associates with them.
const HOME_TICKER: Record<string, string> = {
  "patrick-wieland": "TSLA",
  "ross-cameron": "NVDA",
  "andrew-aziz": "AAPL",
  "matt-miller": "SPY",
};

type Regime = "AGGRESSIVE" | "NORMAL" | "DEFENSIVE";

const REGIME_WIN_P: Record<Regime, number> = {
  AGGRESSIVE: 0.55,
  NORMAL: 0.52,
  DEFENSIVE: 0.48,
};

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;

function lastWeekdays(count: number, includeToday: boolean): Date[] {
  const days: Date[] = [];
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  if (!includeToday) d.setDate(d.getDate() - 1);
  while (days.length < count) {
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6) days.push(new Date(d));
    d.setDate(d.getDate() - 1);
  }
  return days.reverse();
}

function pickRegime(slug: string, day: Date, prev: Regime): Regime {
  const rng = mulberry32(hashString(`${slug}:regime:${dayKey(day)}`));
  const stay = 0.7;
  const order: Regime[] = ["AGGRESSIVE", "NORMAL", "DEFENSIVE"];
  if (rng() < stay) return prev;
  const others = order.filter((r) => r !== prev);
  return others[Math.floor(rng() * others.length)];
}

interface SimTrade {
  underlying: string;
  optionType: "CALL" | "PUT";
  strikeCents: number;
  entryPriceCents: number;
  exitPriceCents: number;
  pnlCents: number;
  qty: number;
  tradedAt: Date;
}

function genTrades(
  slug: string,
  day: Date,
  regime: Regime,
): SimTrade[] {
  const rng = mulberry32(hashString(`${slug}:trades:${dayKey(day)}`));
  const home = HOME_TICKER[slug] ?? "SPY";
  const n =
    regime === "AGGRESSIVE" ? 3 + Math.floor(rng() * 2)
    : regime === "NORMAL" ? 2 + Math.floor(rng() * 2)
    : 1 + Math.floor(rng() * 2);
  const out: SimTrade[] = [];
  for (let i = 0; i < n; i++) {
    const underlying = rng() < 0.4 ? home : UNDERLYINGS[Math.floor(rng() * UNDERLYINGS.length)];
    const optionType: "CALL" | "PUT" = rng() < 0.5 ? "CALL" : "PUT";
    const strike = 20 + Math.floor(rng() * 180); // $20-$200 underlying strike
    const entryCents = 40 + Math.floor(rng() * 260); // $0.40-$3.00 premium
    const qty =
      regime === "AGGRESSIVE" ? 5 + Math.floor(rng() * 8)
      : regime === "NORMAL" ? 2 + Math.floor(rng() * 4)
      : 1 + Math.floor(rng() * 2);
    const win = rng() < REGIME_WIN_P[regime];
    const move = win
      ? 0.3 + rng() * 0.9 // winners keep 30%-120%
      : -(0.2 + rng() * 0.7); // losers bleed 20%-90%
    const pnl = Math.round(qty * entryCents * move);
    const exitCents = Math.max(1, Math.round(entryCents * (1 + move)));
    // 9:35-15:30 ET spread across the session
    const minutes = 9 * 60 + 35 + Math.floor(rng() * (5 * 60 + 55));
    const tradedAt = new Date(day);
    tradedAt.setHours(Math.floor(minutes / 60), minutes % 60, Math.floor(rng() * 60), 0);
    out.push({
      underlying,
      optionType,
      strikeCents: strike * 100,
      entryPriceCents: entryCents,
      exitPriceCents: exitCents,
      pnlCents: pnl,
      qty,
      tradedAt,
    });
  }
  return out;
}

/** Top-3 modeled set by existing sortOrder; null rank = observed, not modeled. */
export async function ensureModelRanks(): Promise<void> {
  const db = getDb();
  const all = await db.select().from(traders);
  for (const t of all) {
    const rank = t.sortOrder >= 1 && t.sortOrder <= 3 ? t.sortOrder : null;
    if (t.modelRank !== rank) {
      await db.update(traders).set({ modelRank: rank }).where(eq(traders.id, t.id));
    }
  }
}

/** One-time backfill: ~30 weekdays of history per trader. No-op if populated. */
export async function seedHistory(): Promise<number> {
  await ensureModelRanks();
  const db = getDb();
  const existing = await db
    .select({ id: traderTrades.id })
    .from(traderTrades)
    .limit(1);
  if (existing.length > 0) return 0;

  const all = await db.select().from(traders).orderBy(asc(traders.sortOrder));
  let inserted = 0;
  for (const t of all) {
    let regime: Regime = "NORMAL";
    for (const day of lastWeekdays(30, false)) {
      regime = pickRegime(t.slug, day, regime);
      const trades = genTrades(t.slug, day, regime);
      if (trades.length > 0) {
        await db.insert(traderTrades).values(
          trades.map((tr) => ({ ...tr, traderId: t.id, source: "SIMULATED" as const })),
        );
        inserted += trades.length;
      }
    }
  }
  return inserted;
}

/**
 * Idempotent "today" tick: the planned number of trades for today is
 * deterministic (1-3 per trader); each call inserts only the missing ones.
 */
export async function runSimTick(): Promise<number> {
  const seeded = await seedHistory();
  const db = getDb();
  const all = await db.select().from(traders).orderBy(asc(traders.sortOrder));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  let inserted = 0;
  for (const t of all) {
    const planned = (hashString(`${t.slug}:count:${dayKey(today)}`) % 3) + 1;
    const todays = await db
      .select({ id: traderTrades.id })
      .from(traderTrades)
      .where(
        and(gte(traderTrades.tradedAt, today), eq(traderTrades.traderId, t.id)),
      );
    const regime = pickRegime(t.slug, today, "NORMAL");
    for (let i = todays.length; i < planned; i++) {
      const [trade] = genTrades(`${t.slug}:${i}`, today, regime);
      await db.insert(traderTrades).values({
        ...trade,
        traderId: t.id,
        source: "SIMULATED",
      });
      inserted += 1;
    }
  }
  return inserted + seeded;
}
