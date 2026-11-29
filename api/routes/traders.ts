import { Hono } from "hono";
import { z } from "zod";
import { asc, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "../queries/connection";
import { traderTrades, traders } from "@db/schema";
import { computeStats, type TraderStats } from "../lib/traderStats";
import { aggregateSignal, computeMdp, type SignalPayload } from "../lib/mdp";
import { ensureModelRanks, runSimTick, seedHistory } from "../lib/simulator";

// ---------------------------------------------------------------------------
// Top-4 YouTube day traders P&L ledger + per-trade tracker.
//
// The stored ledger columns (pnlCents/wins/losses) stay the summary shown on
// the cards; trader_trades is the ground truth the stats and the MDP behavior
// model are computed from. Trades arrive via simulator ticks (until the real
// YouTube ingest lands) or manual/webhook POSTs.
// ---------------------------------------------------------------------------

const SEED_TRADERS = [
  { slug: "patrick-wieland", name: "Patrick Wieland", channel: "Patrick Wieland", ticker: "TSLA", pnlCents: 41200, wins: 6, losses: 3, status: "LIVE", youtubeUrl: "https://www.youtube.com/@PatrickWieland", sortOrder: 1 },
  { slug: "ross-cameron", name: "Ross Cameron", channel: "Warrior Trading", ticker: "NVDA", pnlCents: 125000, wins: 8, losses: 4, status: "LIVE", youtubeUrl: "https://www.youtube.com/@WarriorTrading", sortOrder: 2 },
  { slug: "andrew-aziz", name: "Andrew Aziz", channel: "Bear Bull Traders", ticker: "AAPL", pnlCents: -18500, wins: 3, losses: 5, status: "RECAP", youtubeUrl: "https://www.youtube.com/@BearBullTraders", sortOrder: 3 },
  { slug: "matt-miller", name: "Matt Miller", channel: "Trades by Matt", ticker: "SPY", pnlCents: 9600, wins: 4, losses: 2, status: "RECAP", youtubeUrl: "https://www.youtube.com/@TradesbyMatt", sortOrder: 4 },
] as const;

// Channel handles for the phase-2 YouTube ingest; also stamped onto seeded rows.
const YOUTUBE_HANDLES: Record<string, string> = {
  "patrick-wieland": "@PatrickWieland",
  "ross-cameron": "@WarriorTrading",
  "andrew-aziz": "@BearBullTraders",
  "matt-miller": "@TradesbyMatt",
};

async function ensureSeeded() {
  const db = getDb();
  const rows = await db.select({ id: traders.id }).from(traders).limit(1);
  if (rows.length === 0) {
    await db.insert(traders).values(
      SEED_TRADERS.map((t) => ({
        ...t,
        youtubeHandle: YOUTUBE_HANDLES[t.slug] ?? null,
      })),
    );
  }
  await ensureModelRanks();
  const missingHandle = await db
    .select()
    .from(traders)
    .where(isNull(traders.youtubeHandle));
  for (const t of missingHandle) {
    const handle = YOUTUBE_HANDLES[t.slug];
    if (handle) {
      await db.update(traders).set({ youtubeHandle: handle }).where(eq(traders.id, t.id));
    }
  }
}

/** Loads every trader's trade log (asc) once, shared by all computations. */
async function loadTradesByTrader(): Promise<Map<number, typeof traderTrades.$inferSelect[]>> {
  const db = getDb();
  const rows = await db.select().from(traderTrades).orderBy(asc(traderTrades.tradedAt));
  const map = new Map<number, typeof traderTrades.$inferSelect[]>();
  for (const row of rows) {
    const list = map.get(row.traderId) ?? [];
    list.push(row);
    map.set(row.traderId, list);
  }
  return map;
}

function buildSignal(
  traderRows: (typeof traders.$inferSelect)[],
  tradesByTrader: Map<number, typeof traderTrades.$inferSelect[]>,
): SignalPayload {
  const entries = [];
  const statsBySlug = new Map<string, TraderStats>();
  for (const t of traderRows) {
    if (t.modelRank === null) continue;
    const trades = tradesByTrader.get(t.id) ?? [];
    const mdp = computeMdp(trades);
    if (!mdp) continue;
    statsBySlug.set(t.slug, computeStats(trades));
    entries.push({
      slug: t.slug,
      name: t.name,
      modelRank: t.modelRank,
      state: mdp.state,
      action: mdp.action,
      expectedPnlCents: mdp.expectedPnlCents,
      confidence: mdp.confidence,
    });
  }
  entries.sort((a, b) => a.modelRank - b.modelRank);
  return aggregateSignal(entries, statsBySlug);
}

// Rejects with a Response when TRACKER_KEY is set and the header is missing.
function checkTrackerKey(c: { req: { header: (n: string) => string | undefined } }): Response | null {
  const key = process.env.TRACKER_KEY;
  if (!key) return null;
  if (c.req.header("X-Tracker-Key") === key) return null;
  return Response.json({ error: "Unauthorized" }, { status: 401 });
}

// Deterministic intraday accumulation curve that ends at the trader's current
// P&L — 13 half-hour stamps across the 9:30-16:00 ET session.
function sessionCurve(slug: string, pnlCents: number): number[] {
  let h = 0;
  for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const n = 13;
  const raw: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = Math.sin((h % 997) * 0.13 + i * 1.7) * 0.5 + Math.sin((h % 389) * 0.07 + i * 0.9) * 0.5;
    raw.push(x);
  }
  // normalize so the curve accumulates to pnlCents at the last point
  const sum = raw.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  return raw.map((r) => {
    acc += (r / sum) * pnlCents;
    return Math.round(acc);
  });
}

export const tradersRoutes = new Hono();

tradersRoutes.get("/", async (c) => {
  await ensureSeeded();
  await seedHistory();
  const db = getDb();
  const rows = await db.select().from(traders).orderBy(asc(traders.sortOrder));
  const tradesByTrader = await loadTradesByTrader();
  const list = rows.map((t) => {
    const trades = tradesByTrader.get(t.id) ?? [];
    const stats = computeStats(trades);
    const mdp = t.modelRank !== null ? computeMdp(trades) : null;
    return {
      slug: t.slug,
      name: t.name,
      channel: t.channel,
      ticker: t.ticker,
      pnlCents: t.pnlCents,
      wins: t.wins,
      losses: t.losses,
      status: t.status,
      youtubeUrl: t.youtubeUrl,
      modelRank: t.modelRank,
      stats,
      mdp: mdp
        ? {
            state: mdp.state,
            action: mdp.action,
            expectedPnlCents: mdp.expectedPnlCents,
            confidence: mdp.confidence,
            transitions: mdp.transitions,
          }
        : null,
      updatedAt: t.updatedAt,
      sessionCurve: sessionCurve(t.slug, t.pnlCents),
    };
  });
  const netCents = list.reduce((a, t) => a + t.pnlCents, 0);
  return c.json({
    traders: list,
    signal: buildSignal(rows, tradesByTrader),
    combined: {
      netCents,
      avgCents: list.length ? Math.round(netCents / list.length) : 0,
      totalWins: list.reduce((a, t) => a + t.wins, 0),
      totalLosses: list.reduce((a, t) => a + t.losses, 0),
      liveCount: list.filter((t) => t.status === "LIVE").length,
      // combined session curve = point-wise sum of the four curves
      sessionCurve: list.reduce<number[]>(
        (acc, t) => acc.map((v, i) => v + (t.sessionCurve[i] ?? 0)),
        new Array(13).fill(0),
      ),
    },
  });
});

// Agent-facing aggregate signal (also embedded in GET / above). Registered
// before /:slug/trades so Hono does not treat "signal" as a slug.
tradersRoutes.get("/signal", async (c) => {
  await ensureSeeded();
  await seedHistory();
  const db = getDb();
  const rows = await db.select().from(traders).orderBy(asc(traders.sortOrder));
  return c.json(buildSignal(rows, await loadTradesByTrader()));
});

// Runs one deterministic simulator tick (idempotent per day). Registered
// before /:slug/trades so "ingest" is not treated as a slug.
tradersRoutes.post("/ingest/simulate", async (c) => {
  const denied = checkTrackerKey(c);
  if (denied) return denied;
  const inserted = await runSimTick();
  return c.json({ ok: true, inserted });
});

tradersRoutes.get("/:slug/trades", async (c) => {
  await ensureSeeded();
  const db = getDb();
  const slug = c.req.param("slug");
  const limitParam = Number(c.req.query("limit") ?? "50");
  const limit = Number.isFinite(limitParam)
    ? Math.min(200, Math.max(1, Math.trunc(limitParam)))
    : 50;
  const [trader] = await db.select().from(traders).where(eq(traders.slug, slug));
  if (!trader) return c.json({ error: "Unknown trader" }, 404);
  const rows = await db
    .select()
    .from(traderTrades)
    .where(eq(traderTrades.traderId, trader.id))
    .orderBy(desc(traderTrades.tradedAt))
    .limit(limit);
  return c.json({ trader: slug, trades: rows });
});

const tradeSchema = z.object({
  underlying: z.string().trim().min(1).max(16),
  optionType: z.enum(["CALL", "PUT"]),
  strikeCents: z.number().int().min(0).max(100_000_00),
  entryPriceCents: z.number().int().min(0).max(100_000).optional(),
  exitPriceCents: z.number().int().min(0).max(100_000).optional(),
  pnlCents: z.number().int().min(-100_000_00).max(100_000_00),
  qty: z.number().int().min(1).max(100).default(1),
  tradedAt: z.string().datetime({ offset: true }).optional(),
  source: z.enum(["SIMULATED", "MANUAL", "YOUTUBE"]).default("MANUAL"),
  videoId: z.string().trim().max(32).optional(),
  excerpt: z.string().trim().max(255).optional(),
});

// Manual / webhook trade entry. Keeps the summary ledger in sync.
tradersRoutes.post("/:slug/trades", async (c) => {
  const denied = checkTrackerKey(c);
  if (denied) return denied;
  await ensureSeeded();
  const db = getDb();
  const slug = c.req.param("slug");
  const body = tradeSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) {
    return c.json({ error: "Invalid payload", issues: body.error.issues }, 400);
  }
  const [trader] = await db.select().from(traders).where(eq(traders.slug, slug));
  if (!trader) return c.json({ error: "Unknown trader" }, 404);

  const data = body.data;
  await db.insert(traderTrades).values({
    traderId: trader.id,
    underlying: data.underlying.toUpperCase(),
    optionType: data.optionType,
    strikeCents: data.strikeCents,
    entryPriceCents: data.entryPriceCents ?? null,
    exitPriceCents: data.exitPriceCents ?? null,
    pnlCents: data.pnlCents,
    qty: data.qty,
    tradedAt: data.tradedAt ? new Date(data.tradedAt) : new Date(),
    source: data.source,
    videoId: data.videoId ?? null,
    excerpt: data.excerpt ?? null,
  });

  // Keep the ledger summary consistent with the trade log.
  const win = data.pnlCents > 0;
  const loss = data.pnlCents < 0;
  await db
    .update(traders)
    .set({
      pnlCents: trader.pnlCents + data.pnlCents,
      wins: trader.wins + (win ? 1 : 0),
      losses: trader.losses + (loss ? 1 : 0),
    })
    .where(eq(traders.id, trader.id));

  return c.json({ ok: true });
});

const updateSchema = z.object({
  pnlCents: z.number().int().min(-100_000_00).max(100_000_00).optional(),
  wins: z.number().int().min(0).max(999).optional(),
  losses: z.number().int().min(0).max(999).optional(),
  ticker: z.string().trim().min(1).max(16).toUpperCase().optional(),
  status: z.enum(["LIVE", "RECAP", "OFF"]).optional(),
});

tradersRoutes.post("/:slug", async (c) => {
  await ensureSeeded();
  const slug = c.req.param("slug");
  const body = updateSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) {
    return c.json({ error: "Invalid payload", issues: body.error.issues }, 400);
  }
  if (Object.keys(body.data).length === 0) {
    return c.json({ error: "No fields to update" }, 400);
  }
  const db = getDb();
  const result = await db.update(traders).set(body.data).where(eq(traders.slug, slug));
  if ((result[0] as { affectedRows?: number }).affectedRows === 0) {
    return c.json({ error: "Unknown trader" }, 404);
  }
  const [row] = await db.select().from(traders).where(eq(traders.slug, slug));
  return c.json({ ok: true, trader: row });
});
