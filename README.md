# Schwab Trading Dashboard

Local dashboard for the Schwab options-trading agent: agent telemetry strip,
international markets, and the YouTube day-trader tracker with an MDP
behavior model that feeds a trade signal back to the agent.

## Stack

React 19 + Vite 7 frontend, Hono API (tRPC for app data, REST feeds for the
dashboard), MySQL via drizzle-orm. `npm run dev` for HMR development;
`npm run build && npm start` serves the production build on `PORT` (3000).

Required env (see `.env`): `DATABASE_URL`, plus `APP_ID` / `APP_SECRET` /
`KIMI_AUTH_URL` / `KIMI_OPEN_URL` (Kimi login flow only — placeholders are
fine when viewing the dashboard locally).

## Dashboard feeds

| Endpoint | Purpose |
| --- | --- |
| `GET /api/agent` | Agent telemetry (polls the DB row the agent POSTs to) |
| `GET /api/markets` | International indices, Yahoo Finance with simulated fallback |
| `GET /api/traders` | Trader ledger + trade-log stats + per-trader MDP + aggregate signal |

## Trader tracker

Four channels are seeded (Patrick Wieland, Ross Cameron, Andrew Aziz, Matt
Miller); the first three by `sort_order` are flagged `modelRank` 1–3 as the
MDP behavior-model set, the fourth is observed-only. The `trader_trades`
table is the ground truth; `traders.pnl_cents/wins/losses` remains the
summary ledger shown on cards.

| Endpoint | Purpose |
| --- | --- |
| `GET /api/traders/:slug/trades?limit=` | Recent trade log (newest first) |
| `POST /api/traders/:slug/trades` | Manual/webhook trade entry; keeps the ledger in sync. Set `TRACKER_KEY` to require the `X-Tracker-Key` header |
| `POST /api/traders/ingest/simulate` | Run one simulator tick (idempotent per day): appends today's planned trades. `npm run sim:tick` curls this |
| `GET /api/traders/signal` | Aggregate MDP signal for the Schwab agent: `{action, multiplier}` |

Trade history is currently **simulated** (deterministic per trader+day,
regime-driven so the model has real structure). The phase-2 YouTube ingest
(`YOUTUBE_API_KEY` + LLM extraction via the `ai` SDK) will write
`source=YOUTUBE` rows through the same table; `traders.youtube_handle` is
already stamped for it.

## MDP behavior model

`api/lib/mdp.ts` turns each modeled trader's trade sequence into a Markov
Decision Process: behavior states (`HOT|NEUTRAL|COLD` trailing-5 win rate ×
`SIZE_UP|FLAT|SIZE_DOWN` position-size trend), Laplace-smoothed empirical
transitions, per-state mean P&L as reward, and value iteration
(γ = 0.9) over actions `FOLLOW` / `FOLLOW_HALF` / `SKIP`. The aggregate
(`BOOST|NEUTRAL|DAMPEN`, multiplier 0.5–1.5) is consumed by the
schwab-options-agent as a candidate-score re-weighting — it never blocks
entries or changes sizing.
