import type { MarketQuote } from "@/types/dashboard";
import { formatIndexPrice, formatPercent, formatSigned } from "@/lib/format";
import { Sparkline } from "./Sparkline";

const REGIONS: { key: MarketQuote["region"]; label: string }[] = [
  { key: "AMERICAS", label: "Americas" },
  { key: "EUROPE", label: "Europe" },
  { key: "ASIA-PACIFIC", label: "Asia-Pacific" },
];

function StatusBadge({ open }: { open: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-sm px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-wider ${
        open
          ? "bg-[#00E676]/10 text-[#00E676]"
          : "bg-[#FF5252]/10 text-[#FF5252]"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${open ? "bg-[#00E676] animate-pulse" : "bg-[#FF5252]"}`}
      />
      {open ? "OPEN" : "CLOSED"}
    </span>
  );
}

function MarketCard({ quote }: { quote: MarketQuote }) {
  const up = quote.changePercent >= 0;
  return (
    <article className="group rounded-md border border-[#1E2636] bg-[#141923] p-3.5 transition-colors duration-200 hover:border-[#38BDF8]/40">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold tracking-wide text-[#E6EAF2]">
            {quote.name}
          </h3>
          <p className="mt-0.5 font-mono text-[10px] tracking-wider text-[#8B94A7]">
            {quote.symbol} · {quote.localTime} LOCAL
          </p>
        </div>
        <StatusBadge open={quote.marketOpen} />
      </div>
      <div className="mt-3 flex items-end justify-between gap-2">
        <div>
          <p className="font-mono text-lg font-semibold leading-none text-[#E6EAF2] tabular-nums">
            {formatIndexPrice(quote.price, quote.currency)}
          </p>
          <p
            className={`mt-1.5 font-mono text-xs font-medium tabular-nums ${
              up ? "text-[#00E676]" : "text-[#FF5252]"
            }`}
          >
            {formatSigned(quote.change)} ({formatPercent(quote.changePercent)})
          </p>
        </div>
      </div>
      <div className="mt-2.5">
        <Sparkline
          points={quote.sparkline}
          positive={up}
          id={quote.symbol.replace(/[^a-z0-9]/gi, "")}
        />
      </div>
    </article>
  );
}

export function MarketsPanel({ quotes }: { quotes: MarketQuote[] }) {
  return (
    <section aria-label="International markets" className="space-y-5">
      {REGIONS.map(({ key, label }) => {
        const group = quotes.filter((q) => q.region === key);
        if (group.length === 0) return null;
        return (
          <div key={key}>
            <div className="mb-2.5 flex items-center gap-2.5">
              <span className="h-3 w-0.5 bg-[#38BDF8]" aria-hidden="true" />
              <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8B94A7]">
                {label}
              </h3>
              <span className="h-px flex-1 bg-[#1E2636]" aria-hidden="true" />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {group.map((q) => (
                <MarketCard key={q.symbol} quote={q} />
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}
