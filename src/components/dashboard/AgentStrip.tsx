import { Bot, CircleDollarSign, FileText, TrendingUp, Unplug } from "lucide-react";
import type { AgentPayload } from "@/types/dashboard";
import { formatMoney } from "@/lib/format";

function Metric({
  label,
  value,
  tone = "neutral",
  icon,
}: {
  label: string;
  value: string;
  tone?: "up" | "down" | "neutral" | "cyan";
  icon?: React.ReactNode;
}) {
  const color =
    tone === "up"
      ? "text-[#00E676]"
      : tone === "down"
        ? "text-[#FF5252]"
        : tone === "cyan"
          ? "text-[#38BDF8]"
          : "text-[#E6EAF2]";
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {icon && <span className="shrink-0 text-[#8B94A7]">{icon}</span>}
      <div className="min-w-0">
        <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-[#8B94A7]">{label}</p>
        <p className={`truncate font-mono text-sm font-semibold tabular-nums ${color}`}>{value}</p>
      </div>
    </div>
  );
}

export function AgentStrip({ agent }: { agent: AgentPayload }) {
  const totalUp = agent.totalPnlCents >= 0;
  const unrlUp = agent.unrealizedPnlCents >= 0;
  const stale = agent.linkStale;
  return (
    <section
      aria-label="Schwab options trading agent telemetry"
      className="rounded-md border border-[#1E2636] bg-[#141923] px-4 py-3"
    >
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-sm bg-[#38BDF8]/10">
            <Bot className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
          </span>
          <div>
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-[#8B94A7]">
              Schwab options agent
            </p>
            <div className="flex items-center gap-1.5">
              <span
                className={`rounded-sm px-1.5 py-px font-mono text-[10px] font-bold tracking-wider ${
                  agent.mode === "LIVE"
                    ? "bg-[#FF5252]/15 text-[#FF5252]"
                    : "bg-[#00E676]/10 text-[#00E676]"
                }`}
              >
                {agent.mode}
              </span>
              <span
                className={`rounded-sm px-1.5 py-px font-mono text-[10px] tracking-wider ${
                  stale
                    ? "bg-[#8B94A7]/10 text-[#8B94A7]"
                    : "bg-[#38BDF8]/10 text-[#38BDF8]"
                }`}
              >
                {stale ? "LINK STALE" : agent.status}
              </span>
            </div>
          </div>
        </div>

        <span className="hidden h-8 w-px bg-[#1E2636] md:block" aria-hidden="true" />

        <Metric
          label="Settled cash"
          value={formatMoney(agent.settledCashCents)}
          icon={<CircleDollarSign className="h-4 w-4" aria-hidden="true" />}
        />
        <Metric
          label="Total P&L vs $100 start"
          value={formatMoney(agent.totalPnlCents, { sign: true })}
          tone={totalUp ? "up" : "down"}
          icon={<TrendingUp className="h-4 w-4" aria-hidden="true" />}
        />
        <Metric
          label="Active contract"
          value={agent.activeContract ? `${agent.activeContract} ×${agent.contractQty}` : "— flat —"}
          tone="cyan"
          icon={<FileText className="h-4 w-4" aria-hidden="true" />}
        />
        <Metric
          label="Unrealized"
          value={formatMoney(agent.unrealizedPnlCents, { sign: true })}
          tone={agent.unrealizedPnlCents === 0 ? "neutral" : unrlUp ? "up" : "down"}
        />

        <div className="ml-auto flex min-w-0 items-center gap-2 text-[#8B94A7]">
          {stale && <Unplug className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
          <p className="max-w-[280px] truncate font-mono text-[10px]" title={agent.lastAction ?? undefined}>
            {agent.lastAction ?? "No telemetry yet"}
          </p>
        </div>
      </div>
    </section>
  );
}
