import { useEffect, useState } from "react";
import { Activity, RefreshCw } from "lucide-react";

const CLOCKS = [
  { label: "NYC", tz: "America/New_York" },
  { label: "LDN", tz: "Europe/London" },
  { label: "BER", tz: "Europe/Berlin" },
  { label: "TYO", tz: "Asia/Tokyo" },
  { label: "HKG", tz: "Asia/Hong_Kong" },
];

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function clockTime(now: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(now);
}

interface DashboardHeaderProps {
  feedSource: "live" | "mixed" | "simulated" | null;
  onRefresh: () => void;
  refreshing: boolean;
}

export function DashboardHeader({ feedSource, onRefresh, refreshing }: DashboardHeaderProps) {
  const now = useNow();
  return (
    <header className="sticky top-0 z-20 border-b border-[#1E2636] bg-[#0B0E14]/90 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-sm bg-[#00E676]/10">
            <Activity className="h-4.5 w-4.5 text-[#00E676]" aria-hidden="true" />
          </span>
          <div>
            <h1 className="font-mono text-sm font-bold tracking-[0.14em] text-[#E6EAF2]">
              KIRI<span className="text-[#38BDF8]">·</span>TERMINAL
            </h1>
            <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-[#8B94A7]">
              Markets · Traders · Agent
            </p>
          </div>
        </div>

        {/* world clocks */}
        <div className="order-3 flex w-full flex-wrap gap-x-4 gap-y-1 md:order-none md:w-auto md:flex-1 md:justify-center">
          {CLOCKS.map(({ label, tz }) => (
            <div key={tz} className="flex items-baseline gap-1.5">
              <span className="font-mono text-[9px] font-semibold tracking-wider text-[#38BDF8]">{label}</span>
              <span className="font-mono text-[11px] text-[#E6EAF2] tabular-nums">
                {clockTime(now, tz)}
              </span>
            </div>
          ))}
        </div>

        <div className="ml-auto flex items-center gap-3 md:ml-0">
          {feedSource && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-sm px-2 py-1 font-mono text-[10px] font-semibold tracking-wider ${
                feedSource === "live"
                  ? "bg-[#00E676]/10 text-[#00E676]"
                  : feedSource === "mixed"
                    ? "bg-[#38BDF8]/10 text-[#38BDF8]"
                    : "bg-[#FFB74D]/10 text-[#FFB74D]"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  feedSource === "live" ? "animate-pulse bg-[#00E676]" : feedSource === "mixed" ? "bg-[#38BDF8]" : "bg-[#FFB74D]"
                }`}
              />
              {feedSource === "live" ? "LIVE FEED" : feedSource === "mixed" ? "PARTIAL FEED" : "SIMULATED FEED"}
            </span>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-sm border border-[#1E2636] bg-[#141923] text-[#8B94A7] transition-colors hover:border-[#38BDF8]/50 hover:text-[#38BDF8] focus-visible:outline-2 focus-visible:outline-[#38BDF8] disabled:opacity-50 cursor-pointer"
            aria-label="Refresh all feeds"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
