import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, ExternalLink, Pencil, Radio, Users, Zap } from "lucide-react";
import type { MdpAction, Trader, TraderMdp, TraderTrade, TradersPayload } from "@/types/dashboard";
import { formatMoney } from "@/lib/format";
import { SessionCurve } from "./SessionCurve";
import { TraderEditDialog } from "./TraderEditDialog";

function TraderStatusBadge({ status }: { status: Trader["status"] }) {
  if (status === "LIVE") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-sm bg-[#FF5252]/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-[#FF5252]">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#FF5252]" />
        LIVE
      </span>
    );
  }
  if (status === "RECAP") {
    return (
      <span className="inline-flex items-center rounded-sm bg-[#38BDF8]/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-[#38BDF8]">
        RECAP
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-sm bg-[#8B94A7]/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-[#8B94A7]">
      OFF
    </span>
  );
}

const STATE_COLORS: Record<string, string> = {
  HOT: "text-[#00E676]",
  NEUTRAL: "text-[#38BDF8]",
  COLD: "text-[#FF5252]",
};

const ACTION_STYLE: Record<MdpAction, string> = {
  FOLLOW: "bg-[#00E676]/10 text-[#00E676]",
  FOLLOW_HALF: "bg-[#38BDF8]/10 text-[#38BDF8]",
  SKIP: "bg-[#8B94A7]/10 text-[#8B94A7]",
};

function MdpBadge({ mdp }: { mdp: TraderMdp }) {
  const perf = mdp.state.split("|")[0];
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span
        className={`inline-flex items-center rounded-sm bg-[#1E2636] px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider ${STATE_COLORS[perf] ?? "text-[#8B94A7]"}`}
        title={`Behavior state: ${mdp.state} (${mdp.transitions} transitions learned)`}
      >
        {mdp.state}
      </span>
      <span
        className={`inline-flex items-center rounded-sm px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider ${ACTION_STYLE[mdp.action]}`}
        title={`Policy action · expected next trade ${formatMoney(mdp.expectedPnlCents, { sign: true })} · ${mdp.confidence} confidence`}
      >
        <Zap className="mr-0.5 h-2.5 w-2.5" aria-hidden="true" />
        {mdp.action} · {mdp.confidence}
      </span>
    </span>
  );
}

function RecentTrades({ trader }: { trader: Trader }) {
  const [open, setOpen] = useState(false);
  const [trades, setTrades] = useState<TraderTrade[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || trades) return;
    let cancelled = false;
    fetch(`/api/traders/${trader.slug}/trades?limit=8`, {
      headers: { Accept: "application/json" },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = (await res.json()) as { trades: TraderTrade[] };
        if (!cancelled) setTrades(payload.trades);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "fetch failed");
      });
    return () => {
      cancelled = true;
    };
  }, [open, trades, trader.slug]);

  return (
    <div className="mt-2 border-t border-[#1E2636] pt-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex min-h-[32px] items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-[#8B94A7] transition-colors hover:text-[#38BDF8] cursor-pointer"
      >
        {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        Recent trades ({trader.stats.totalTrades})
      </button>
      {open && (
        <div className="mt-1 space-y-1">
          {error && <p className="font-mono text-[10px] text-[#FF5252]">{error}</p>}
          {!trades && !error && <p className="font-mono text-[10px] text-[#8B94A7]">Loading…</p>}
          {trades?.length === 0 && (
            <p className="font-mono text-[10px] text-[#8B94A7]">No trades logged yet.</p>
          )}
          {trades?.map((t) => (
            <div
              key={t.id}
              className="flex items-center justify-between font-mono text-[10px] text-[#8B94A7]"
            >
              <span>
                <span className="text-[#E6EAF2]">{t.underlying}</span>{" "}
                {t.strikeCents / 100} {t.optionType[0]} · ×{t.qty} ·{" "}
                {new Date(t.tradedAt).toLocaleDateString("en-US", { month: "numeric", day: "numeric" })}{" "}
                {t.source === "SIMULATED" ? "· SIM" : t.source === "YOUTUBE" ? "· YT" : ""}
              </span>
              <span className={t.pnlCents >= 0 ? "text-[#00E676]" : "text-[#FF5252]"}>
                {formatMoney(t.pnlCents, { sign: true })}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function TraderCard({
  trader,
  maxAbsPnl,
  onEdit,
}: {
  trader: Trader;
  maxAbsPnl: number;
  onEdit: (t: Trader) => void;
}) {
  const up = trader.pnlCents >= 0;
  const barPct = Math.max(4, Math.round((Math.abs(trader.pnlCents) / (maxAbsPnl || 1)) * 100));
  const { stats } = trader;
  const pf = stats.profitFactor;
  return (
    <article className="flex flex-col rounded-md border border-[#1E2636] bg-[#141923] p-4 transition-colors duration-200 hover:border-[#38BDF8]/40">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-[#E6EAF2]">{trader.name}</h3>
          {trader.youtubeUrl ? (
            <a
              href={trader.youtubeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-0.5 inline-flex min-h-[24px] items-center gap-1 font-mono text-[11px] text-[#38BDF8] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-[#38BDF8]"
            >
              {trader.channel}
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          ) : (
            <p className="mt-0.5 font-mono text-[11px] text-[#8B94A7]">{trader.channel}</p>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <TraderStatusBadge status={trader.status} />
          <span
            className={`inline-flex items-center rounded-sm px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider ${
              trader.modelRank !== null
                ? "bg-[#38BDF8]/10 text-[#38BDF8]"
                : "bg-[#8B94A7]/10 text-[#8B94A7]"
            }`}
          >
            {trader.modelRank !== null ? `MODELED #${trader.modelRank}` : "OBSERVED"}
          </span>
        </div>
      </div>

      <div className="mt-3 flex items-end justify-between">
        <p
          className={`font-mono text-2xl font-bold leading-none tabular-nums ${
            up ? "text-[#00E676]" : "text-[#FF5252]"
          }`}
        >
          {formatMoney(trader.pnlCents, { sign: true })}
        </p>
        <p className="font-mono text-[11px] text-[#8B94A7]">
          <span className="text-[#E6EAF2]">{trader.ticker}</span> · {trader.wins}W/{trader.losses}L
        </p>
      </div>

      {/* trade-log stats */}
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-[#8B94A7]">
        <span>
          WR <span className="text-[#E6EAF2]">{stats.winRatePct ?? "—"}%</span>
        </span>
        <span>
          PF <span className="text-[#E6EAF2]">{pf ?? "—"}</span>
        </span>
        <span>
          Exp{" "}
          <span className={stats.expectancyCents === null ? "text-[#E6EAF2]" : stats.expectancyCents >= 0 ? "text-[#00E676]" : "text-[#FF5252]"}>
            {stats.expectancyCents !== null ? formatMoney(stats.expectancyCents, { sign: true }) : "—"}
          </span>
        </span>
        <span>
          {stats.totalTrades} trades{stats.sizeTrend ? ` · ${stats.sizeTrend.replace("SIZE_", "")}` : ""}
        </span>
      </div>

      {/* MDP behavior model */}
      {trader.mdp && (
        <div className="mt-2">
          <MdpBadge mdp={trader.mdp} />
        </div>
      )}

      {/* comparative bar */}
      <div className="mt-3" aria-hidden="true">
        <div className="flex h-1.5 w-full items-center rounded-full bg-[#0B0E14]">
          <div
            className={`h-1.5 rounded-full transition-all duration-500 ${up ? "bg-[#00E676]" : "bg-[#FF5252]"}`}
            style={{ width: `${barPct}%` }}
          />
        </div>
      </div>

      <RecentTrades trader={trader} />

      <div className="mt-2 flex items-center justify-between border-t border-[#1E2636] pt-3">
        <p className="font-mono text-[10px] uppercase tracking-wider text-[#8B94A7]">
          Realized today
        </p>
        <button
          type="button"
          onClick={() => onEdit(trader)}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-sm px-2 font-mono text-[11px] text-[#8B94A7] transition-colors hover:bg-[#1E2636]/60 hover:text-[#38BDF8] focus-visible:outline-2 focus-visible:outline-[#38BDF8] cursor-pointer"
          aria-label={`Edit ${trader.name} ledger`}
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          EDIT
        </button>
      </div>
    </article>
  );
}

export function TradersPanel({
  payload,
  onChanged,
}: {
  payload: TradersPayload;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState<Trader | null>(null);
  const { traders, combined, signal } = payload;
  const maxAbs = Math.max(...traders.map((t) => Math.abs(t.pnlCents)), 1);
  const netUp = combined.netCents >= 0;
  const signalColor =
    signal.action === "BOOST" ? "text-[#00E676]" : signal.action === "DAMPEN" ? "text-[#FF5252]" : "text-[#38BDF8]";

  return (
    <section aria-label="Top YouTube day traders P&L">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {/* trader cards */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-2">
          {traders.map((t) => (
            <TraderCard key={t.slug} trader={t} maxAbsPnl={maxAbs} onEdit={setEditing} />
          ))}
        </div>

        {/* combined total */}
        <article className="flex flex-col rounded-md border border-[#38BDF8]/30 bg-[#141923] p-5">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8B94A7]">
              <Users className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
              Combined net total
            </h3>
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] tracking-wider text-[#8B94A7]">
              <Radio className="h-3 w-3 text-[#FF5252]" aria-hidden="true" />
              {combined.liveCount} LIVE
            </span>
          </div>
          <p
            className={`mt-4 font-mono text-4xl font-bold leading-none tabular-nums xl:text-5xl ${
              netUp ? "text-[#00E676]" : "text-[#FF5252]"
            }`}
          >
            {formatMoney(combined.netCents, { sign: true })}
          </p>
          <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[#1E2636] pt-4">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-wider text-[#8B94A7]">Avg / trader</p>
              <p className={`mt-1 font-mono text-sm font-semibold tabular-nums ${combined.avgCents >= 0 ? "text-[#00E676]" : "text-[#FF5252]"}`}>
                {formatMoney(combined.avgCents, { sign: true })}
              </p>
            </div>
            <div>
              <p className="font-mono text-[10px] uppercase tracking-wider text-[#8B94A7]">Wins</p>
              <p className="mt-1 font-mono text-sm font-semibold text-[#00E676] tabular-nums">{combined.totalWins}</p>
            </div>
            <div>
              <p className="font-mono text-[10px] uppercase tracking-wider text-[#8B94A7]">Losses</p>
              <p className="mt-1 font-mono text-sm font-semibold text-[#FF5252] tabular-nums">{combined.totalLosses}</p>
            </div>
          </div>

          {/* aggregate MDP signal fed to the Schwab agent */}
          <div className="mt-4 border-t border-[#1E2636] pt-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-[#8B94A7]">
              Agent signal (MDP, {signal.traders.length} modeled)
            </p>
            <p className={`mt-1 font-mono text-lg font-bold tabular-nums ${signalColor}`}>
              {signal.action} ×{signal.multiplier.toFixed(2)}
            </p>
            <div className="mt-1 space-y-0.5">
              {signal.traders.map((e) => (
                <p key={e.slug} className="font-mono text-[10px] text-[#8B94A7]">
                  <span className="text-[#E6EAF2]">{e.name.split(" ")[0]}</span> {e.state} → {e.action}{" "}
                  <span className={e.expectedPnlCents >= 0 ? "text-[#00E676]" : "text-[#FF5252]"}>
                    {formatMoney(e.expectedPnlCents, { sign: true })}
                  </span>{" "}
                  · {e.confidence}
                </p>
              ))}
              {signal.traders.length === 0 && (
                <p className="font-mono text-[10px] text-[#8B94A7]">
                  Not enough trade history yet — collecting.
                </p>
              )}
            </div>
          </div>

          <div className="mt-4 flex-1">
            <p className="mb-2 font-mono text-[10px] uppercase tracking-wider text-[#8B94A7]">
              Cumulative session curve
            </p>
            <SessionCurve points={combined.sessionCurve} id="combined" height={150} />
          </div>
          <p className="mt-3 border-t border-[#1E2636] pt-3 text-[11px] leading-relaxed text-[#8B94A7]">
            Aggregated realized P&L across all tracked traders for today's session. Trade
            history feeding the stats and the behavior model is currently simulated.
          </p>
        </article>
      </div>

      <TraderEditDialog
        trader={editing}
        onClose={() => setEditing(null)}
        onSaved={onChanged}
      />
    </section>
  );
}
