import { useCallback, useState } from "react";
import { usePolling } from "@/hooks/usePolling";
import type { AgentPayload, MarketsPayload, TradersPayload } from "@/types/dashboard";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { AgentStrip } from "@/components/dashboard/AgentStrip";
import { MarketsPanel } from "@/components/dashboard/MarketsPanel";
import { TradersPanel } from "@/components/dashboard/TradersPanel";
import { Skeleton } from "@/components/ui/skeleton";

function PanelSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-36 rounded-md bg-[#141923]" />
      ))}
    </div>
  );
}

function FeedError({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="rounded-md border border-[#FF5252]/40 bg-[#FF5252]/5 px-4 py-6 text-center"
    >
      <p className="font-mono text-sm text-[#FF5252]">Feed unavailable — {message}</p>
      <p className="mt-1 text-xs text-[#8B94A7]">Retrying automatically on the next poll cycle.</p>
    </div>
  );
}

export default function Home() {
  const markets = usePolling<MarketsPayload>("/api/markets", 15_000);
  const traders = usePolling<TradersPayload>("/api/traders", 15_000);
  const agent = usePolling<AgentPayload>("/api/agent", 10_000);
  const [refreshing, setRefreshing] = useState(false);

  const refreshAll = useCallback(() => {
    setRefreshing(true);
    markets.refresh();
    traders.refresh();
    agent.refresh();
    setTimeout(() => setRefreshing(false), 600);
  }, [markets, traders, agent]);

  return (
    <div className="min-h-dvh bg-[#0B0E14] font-sans text-[#E6EAF2] antialiased">
      <DashboardHeader
        feedSource={markets.data?.source ?? null}
        onRefresh={refreshAll}
        refreshing={refreshing}
      />

      <main className="mx-auto max-w-[1600px] space-y-6 px-4 py-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6">
        {/* Schwab agent telemetry strip */}
        {agent.data ? (
          <AgentStrip agent={agent.data} />
        ) : agent.error ? (
          <FeedError message={agent.error} />
        ) : (
          <Skeleton className="h-[68px] rounded-md bg-[#141923]" />
        )}

        {/* International markets */}
        <section aria-labelledby="markets-heading">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2
              id="markets-heading"
              className="font-mono text-xs font-bold uppercase tracking-[0.22em] text-[#E6EAF2]"
            >
              International Markets
            </h2>
            {markets.data && (
              <p className="font-mono text-[10px] text-[#8B94A7]">
                {markets.data.quotes.filter((q) => q.marketOpen).length}/{markets.data.quotes.length} exchanges open
                · updated {new Date(markets.data.fetchedAt).toLocaleTimeString("en-GB", { hour12: false })}
              </p>
            )}
          </div>
          {markets.data ? (
            <MarketsPanel quotes={markets.data.quotes} />
          ) : markets.error ? (
            <FeedError message={markets.error} />
          ) : (
            <PanelSkeleton rows={6} />
          )}
        </section>

        {/* Day traders P&L */}
        <section aria-labelledby="traders-heading">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2
              id="traders-heading"
              className="font-mono text-xs font-bold uppercase tracking-[0.22em] text-[#E6EAF2]"
            >
              Top Day Traders — Daily P&L
            </h2>
            <p className="font-mono text-[10px] text-[#8B94A7]">4 tracked channels · top 3 behavior-modeled</p>
          </div>
          {traders.data ? (
            <TradersPanel payload={traders.data} onChanged={traders.refresh} />
          ) : traders.error ? (
            <FeedError message={traders.error} />
          ) : (
            <PanelSkeleton rows={3} />
          )}
        </section>

        <footer className="border-t border-[#1E2636] pt-4">
          <p className="text-center font-mono text-[10px] leading-relaxed tracking-wide text-[#8B94A7]">
            {markets.data?.source === "live"
              ? "Market data: Yahoo Finance (15s refresh)."
              : "Market data is currently SIMULATED — the live quote source is unreachable from this deployment."}{" "}
            Trader ledgers are manual/webhook overrides, not broker statements. Not financial advice.
          </p>
        </footer>
      </main>
    </div>
  );
}
