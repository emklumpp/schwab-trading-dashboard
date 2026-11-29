import {
  mysqlTable,
  mysqlEnum,
  serial,
  varchar,
  text,
  timestamp,
  int,
  bigint,
} from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: serial("id").primaryKey(),
  unionId: varchar("unionId", { length: 255 }).notNull().unique(),
  name: varchar("name", { length: 255 }),
  email: varchar("email", { length: 320 }),
  avatar: text("avatar"),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt")
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
  lastSignInAt: timestamp("lastSignInAt").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

// TODO: Add your tables here. See docs/Database.md for schema examples and patterns.
//
// Example:
// export const posts = mysqlTable("posts", {
//   id: serial("id").primaryKey(),
//   title: varchar("title", { length: 255 }).notNull(),
//   content: text("content"),
//   createdAt: timestamp("created_at").notNull().defaultNow(),
// });
//
// Note: FK columns referencing a serial() PK must use:
//   bigint("columnName", { mode: "number", unsigned: true }).notNull()

// --- Dashboard tables -------------------------------------------------------

// Money is stored in integer cents to avoid float drift.

export const traders = mysqlTable("traders", {
  id: serial("id").primaryKey(),
  slug: varchar("slug", { length: 64 }).notNull().unique(),
  name: varchar("name", { length: 128 }).notNull(),
  channel: varchar("channel", { length: 128 }).notNull(),
  ticker: varchar("ticker", { length: 16 }).notNull(),
  pnlCents: int("pnl_cents").notNull().default(0),
  wins: int("wins").notNull().default(0),
  losses: int("losses").notNull().default(0),
  status: mysqlEnum("status", ["LIVE", "RECAP", "OFF"]).notNull().default("OFF"),
  youtubeUrl: varchar("youtube_url", { length: 255 }),
  youtubeHandle: varchar("youtube_handle", { length: 64 }),
  // 1-3 = member of the MDP behavior-model set; null = observed, not modeled.
  modelRank: int("model_rank"),
  sortOrder: int("sort_order").notNull().default(0),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

// Per-trade log backing the tracker. `traders.pnlCents/wins/losses` remain the
// dashboard's ledger summary; this table is the ground truth the stats and the
// MDP behavior model are computed from.
export const traderTrades = mysqlTable("trader_trades", {
  id: serial("id").primaryKey(),
  traderId: bigint("trader_id", { mode: "number", unsigned: true })
    .notNull()
    .references(() => traders.id),
  underlying: varchar("underlying", { length: 16 }).notNull(),
  optionType: mysqlEnum("option_type", ["CALL", "PUT"]).notNull(),
  strikeCents: int("strike_cents").notNull(),
  entryPriceCents: int("entry_price_cents"),
  exitPriceCents: int("exit_price_cents"),
  pnlCents: int("pnl_cents").notNull(),
  qty: int("qty").notNull().default(1),
  tradedAt: timestamp("traded_at").notNull(),
  source: mysqlEnum("source", ["SIMULATED", "MANUAL", "YOUTUBE"])
    .notNull()
    .default("SIMULATED"),
  videoId: varchar("video_id", { length: 32 }),
  excerpt: varchar("excerpt", { length: 255 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type Trader = typeof traders.$inferSelect;
export type InsertTrader = typeof traders.$inferInsert;

// Single-row table holding the latest telemetry pushed by the Schwab
// options-trading agent (or a relay reading its data/agent_state.json).
export const agentState = mysqlTable("agent_state", {
  id: serial("id").primaryKey(),
  mode: mysqlEnum("mode", ["DRY_RUN", "LIVE"]).notNull().default("DRY_RUN"),
  status: mysqlEnum("status", ["RUNNING", "IDLE", "OFFLINE"])
    .notNull()
    .default("OFFLINE"),
  startingCashCents: int("starting_cash_cents").notNull().default(10000),
  settledCashCents: int("settled_cash_cents").notNull().default(10000),
  realizedPnlCents: int("realized_pnl_cents").notNull().default(0),
  unrealizedPnlCents: int("unrealized_pnl_cents").notNull().default(0),
  activeContract: varchar("active_contract", { length: 64 }),
  contractQty: int("contract_qty").notNull().default(0),
  lastAction: varchar("last_action", { length: 255 }),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export type AgentState = typeof agentState.$inferSelect;
export type InsertAgentState = typeof agentState.$inferInsert;

export type TraderTrade = typeof traderTrades.$inferSelect;
export type InsertTraderTrade = typeof traderTrades.$inferInsert;
