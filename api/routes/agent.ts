import { Hono } from "hono";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb } from "../queries/connection";
import { agentState } from "@db/schema";

// ---------------------------------------------------------------------------
// Schwab $100 options-agent telemetry.
//
// The agent (or a tiny relay reading its data/agent_state.json) pushes state
// to POST /api/agent; the dashboard polls GET /api/agent. Until the first push
// arrives we serve a seeded DRY_RUN snapshot and report status OFFLINE/IDLE.
// ---------------------------------------------------------------------------

const ROW_ID = 1;

async function ensureSeeded() {
  const db = getDb();
  const rows = await db.select({ id: agentState.id }).from(agentState).limit(1);
  if (rows.length === 0) {
    await db.insert(agentState).values({
      id: ROW_ID,
      mode: "DRY_RUN",
      status: "IDLE",
      startingCashCents: 10000,
      settledCashCents: 10000,
      realizedPnlCents: 0,
      unrealizedPnlCents: 0,
      activeContract: null,
      contractQty: 0,
      lastAction: "Awaiting first telemetry push from schwab-options-agent",
    });
  }
}

export const agentRoutes = new Hono();

agentRoutes.get("/", async (c) => {
  await ensureSeeded();
  const db = getDb();
  const [row] = await db.select().from(agentState).limit(1);
  const ageMs = Date.now() - new Date(row.updatedAt).getTime();
  return c.json({
    ...row,
    // If nothing has pushed for over 2 minutes the link is stale.
    linkStale: ageMs > 120_000,
    totalPnlCents:
      row.settledCashCents - row.startingCashCents + row.unrealizedPnlCents,
  });
});

const pushSchema = z.object({
  mode: z.enum(["DRY_RUN", "LIVE"]).optional(),
  status: z.enum(["RUNNING", "IDLE", "OFFLINE"]).optional(),
  settledCashCents: z.number().int().min(0).optional(),
  realizedPnlCents: z.number().int().optional(),
  unrealizedPnlCents: z.number().int().optional(),
  activeContract: z.string().trim().max(64).nullable().optional(),
  contractQty: z.number().int().min(0).max(100).optional(),
  lastAction: z.string().trim().max(255).optional(),
});

agentRoutes.post("/", async (c) => {
  await ensureSeeded();
  const body = pushSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) {
    return c.json({ error: "Invalid payload", issues: body.error.issues }, 400);
  }
  const db = getDb();
  await db
    .update(agentState)
    .set({ ...body.data, status: body.data.status ?? "RUNNING" })
    .where(eq(agentState.id, ROW_ID));
  return c.json({ ok: true });
});
