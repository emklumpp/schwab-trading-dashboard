export interface MarketQuote {
  symbol: string;
  name: string;
  region: "AMERICAS" | "EUROPE" | "ASIA-PACIFIC";
  currency: string;
  price: number;
  change: number;
  changePercent: number;
  sparkline: number[];
  marketOpen: boolean;
  localTime: string;
  source: "live" | "simulated";
}

export interface MarketsPayload {
  quotes: MarketQuote[];
  source: "live" | "mixed" | "simulated";
  fetchedAt: string;
}

export type TraderStatus = "LIVE" | "RECAP" | "OFF";

export interface TraderStats {
  totalTrades: number;
  wins: number;
  losses: number;
  winRatePct: number | null;
  avgWinCents: number | null;
  avgLossCents: number | null;
  profitFactor: number | null;
  expectancyCents: number | null;
  streak: number;
  trailing5WinRatePct: number | null;
  sizeTrend: "SIZE_UP" | "FLAT" | "SIZE_DOWN" | null;
}

export type MdpAction = "FOLLOW" | "FOLLOW_HALF" | "SKIP";
export type MdpConfidence = "LOW" | "MED" | "HIGH";

export interface TraderMdp {
  state: string;
  action: MdpAction;
  expectedPnlCents: number;
  confidence: MdpConfidence;
  transitions: number;
}

export type TradeSource = "SIMULATED" | "MANUAL" | "YOUTUBE";

export interface TraderTrade {
  id: number;
  traderId: number;
  underlying: string;
  optionType: "CALL" | "PUT";
  strikeCents: number;
  entryPriceCents: number | null;
  exitPriceCents: number | null;
  pnlCents: number;
  qty: number;
  tradedAt: string;
  source: TradeSource;
  videoId: string | null;
  excerpt: string | null;
}

export type SignalAction = "BOOST" | "NEUTRAL" | "DAMPEN";

export interface TradersSignalPayload {
  action: SignalAction;
  multiplier: number;
  generatedAt: string;
  traders: {
    slug: string;
    name: string;
    modelRank: number;
    state: string;
    action: MdpAction;
    expectedPnlCents: number;
    confidence: MdpConfidence;
  }[];
}

export interface Trader {
  slug: string;
  name: string;
  channel: string;
  ticker: string;
  pnlCents: number;
  wins: number;
  losses: number;
  status: TraderStatus;
  youtubeUrl: string | null;
  modelRank: number | null;
  stats: TraderStats;
  mdp: TraderMdp | null;
  updatedAt: string;
  sessionCurve: number[];
}

export interface TradersPayload {
  traders: Trader[];
  signal: TradersSignalPayload;
  combined: {
    netCents: number;
    avgCents: number;
    totalWins: number;
    totalLosses: number;
    liveCount: number;
    sessionCurve: number[];
  };
}

export interface AgentPayload {
  id: number;
  mode: "DRY_RUN" | "LIVE";
  status: "RUNNING" | "IDLE" | "OFFLINE";
  startingCashCents: number;
  settledCashCents: number;
  realizedPnlCents: number;
  unrealizedPnlCents: number;
  activeContract: string | null;
  contractQty: number;
  lastAction: string | null;
  updatedAt: string;
  linkStale: boolean;
  totalPnlCents: number;
}
