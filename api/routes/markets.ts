import { Hono } from "hono";
import { log } from "../lib/logger";

// ---------------------------------------------------------------------------
// International markets feed.
//
// Primary source: Yahoo Finance v8 chart endpoint (server-side proxy to dodge
// CORS). When Yahoo is unreachable (e.g. no outbound network) we fall back to
// a deterministic simulated feed and say so explicitly via `source`, so the UI
// can label the data honestly.
// ---------------------------------------------------------------------------

interface IndexDef {
  symbol: string;
  name: string;
  region: "AMERICAS" | "EUROPE" | "ASIA-PACIFIC";
  currency: string;
  tz: string;
  openMin: number; // minutes after midnight, exchange-local
  closeMin: number;
  base: number; // simulation anchor level
  decimals: number;
}

const INDICES: IndexDef[] = [
  { symbol: "^GSPC", name: "S&P 500", region: "AMERICAS", currency: "USD", tz: "America/New_York", openMin: 570, closeMin: 960, base: 6812.4, decimals: 2 },
  { symbol: "^IXIC", name: "NASDAQ", region: "AMERICAS", currency: "USD", tz: "America/New_York", openMin: 570, closeMin: 960, base: 23218.7, decimals: 2 },
  { symbol: "^BVSP", name: "Bovespa", region: "AMERICAS", currency: "BRL", tz: "America/Sao_Paulo", openMin: 600, closeMin: 1020, base: 148920.0, decimals: 0 },
  { symbol: "^FTSE", name: "FTSE 100", region: "EUROPE", currency: "GBP", tz: "Europe/London", openMin: 480, closeMin: 990, base: 9648.2, decimals: 2 },
  { symbol: "^GDAXI", name: "DAX", region: "EUROPE", currency: "EUR", tz: "Europe/Berlin", openMin: 540, closeMin: 1050, base: 23912.5, decimals: 2 },
  { symbol: "^FCHI", name: "CAC 40", region: "EUROPE", currency: "EUR", tz: "Europe/Paris", openMin: 540, closeMin: 1050, base: 7987.6, decimals: 2 },
  { symbol: "^N225", name: "Nikkei 225", region: "ASIA-PACIFIC", currency: "JPY", tz: "Asia/Tokyo", openMin: 540, closeMin: 900, base: 50310.8, decimals: 2 },
  { symbol: "^HSI", name: "Hang Seng", region: "ASIA-PACIFIC", currency: "HKD", tz: "Asia/Hong_Kong", openMin: 570, closeMin: 960, base: 26148.3, decimals: 2 },
  { symbol: "^KS11", name: "KOSPI", region: "ASIA-PACIFIC", currency: "KRW", tz: "Asia/Seoul", openMin: 540, closeMin: 930, base: 3987.1, decimals: 2 },
  { symbol: "^NSEI", name: "Nifty 50", region: "ASIA-PACIFIC", currency: "INR", tz: "Asia/Kolkata", openMin: 555, closeMin: 930, base: 25912.4, decimals: 2 },
];

export interface MarketQuote {
  symbol: string;
  name: string;
  region: IndexDef["region"];
  currency: string;
  price: number;
  change: number;
  changePercent: number;
  sparkline: number[]; // 30 intraday points, oldest -> newest
  marketOpen: boolean;
  localTime: string; // exchange-local HH:MM
  source: "live" | "simulated";
}

// --- exchange-local time helpers -------------------------------------------

function localParts(tz: string, now: Date): { minutes: number; day: number; hhmm: string } {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hour12: false,
  });
  const parts = fmt.formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const hour = parseInt(get("hour"), 10) % 24;
  const minute = parseInt(get("minute"), 10);
  const weekday = get("weekday"); // Mon..Sun
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return {
    minutes: hour * 60 + minute,
    day: days.indexOf(weekday),
    hhmm: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}

function isMarketOpen(def: IndexDef, now: Date): boolean {
  const { minutes, day } = localParts(def.tz, now);
  if (day === 0 || day === 6) return false;
  return minutes >= def.openMin && minutes < def.closeMin;
}

// --- deterministic simulation ----------------------------------------------
// A quote that moves every poll but is reproducible from (symbol, time-bucket),
// so server restarts don't teleport prices.

function hash32(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function noise(seed: number): number {
  // cheap deterministic pseudo-random in [-1, 1]
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

function simulatedQuote(def: IndexDef, now: Date): MarketQuote {
  const bucket = Math.floor(now.getTime() / 15000); // 15s buckets
  const seedBase = hash32(def.symbol);
  // slow daily drift + per-bucket jitter
  const dayBucket = Math.floor(now.getTime() / 86400000);
  const driftPct = noise(seedBase + dayBucket) * 0.014; // +/-1.4% daily bias
  const points: number[] = [];
  let prevClose = def.base * (1 + driftPct * 0.4);
  for (let i = 29; i >= 0; i--) {
    const t = bucket - i * 20; // ~5min spacing between points
    const wobble = noise(seedBase + t) * 0.0035;
    const trend = driftPct * (1 - i / 30);
    points.push(def.base * (1 + trend + wobble));
  }
  const price = points[points.length - 1];
  const change = price - prevClose;
  const { hhmm } = localParts(def.tz, now);
  const f = Math.pow(10, def.decimals);
  return {
    symbol: def.symbol,
    name: def.name,
    region: def.region,
    currency: def.currency,
    price: Math.round(price * f) / f,
    change: Math.round(change * f) / f,
    changePercent: Math.round((change / prevClose) * 10000) / 100,
    sparkline: points.map((p) => Math.round(p * f) / f),
    marketOpen: isMarketOpen(def, now),
    localTime: hhmm,
    source: "simulated",
  };
}

// --- Yahoo live fetch --------------------------------------------------------

async function fetchYahooQuote(def: IndexDef, now: Date): Promise<MarketQuote> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(def.symbol)}?interval=5m&range=1d`;
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (dashboard-proxy)" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`yahoo ${res.status} for ${def.symbol}`);
  const json = (await res.json()) as any;
  const result = json?.chart?.result?.[0];
  const meta = result?.meta;
  const closes: number[] = (result?.indicators?.quote?.[0]?.close ?? []).filter(
    (v: unknown): v is number => typeof v === "number",
  );
  const price = meta?.regularMarketPrice;
  const prevClose = meta?.chartPreviousClose ?? meta?.previousClose;
  if (typeof price !== "number" || typeof prevClose !== "number" || closes.length === 0) {
    throw new Error(`incomplete yahoo payload for ${def.symbol}`);
  }
  const sparkline = closes.slice(-30);
  const change = price - prevClose;
  const { hhmm } = localParts(def.tz, now);
  return {
    symbol: def.symbol,
    name: def.name,
    region: def.region,
    currency: def.currency,
    price,
    change,
    changePercent: (change / prevClose) * 100,
    sparkline,
    marketOpen: isMarketOpen(def, now),
    localTime: hhmm,
    source: "live",
  };
}

// --- cached handler ------------------------------------------------------------

interface MarketsPayload {
  quotes: MarketQuote[];
  source: "live" | "mixed" | "simulated";
  fetchedAt: string;
}

let cache: { at: number; payload: MarketsPayload } | null = null;
const CACHE_MS = 15_000;

export const marketsRoutes = new Hono();

marketsRoutes.get("/", async (c) => {
  const now = Date.now();
  if (cache && now - cache.at < CACHE_MS) {
    return c.json(cache.payload);
  }
  const nowDate = new Date(now);
  const quotes = await Promise.all(
    INDICES.map(async (def) => {
      try {
        return await fetchYahooQuote(def, nowDate);
      } catch (err) {
        return simulatedQuote(def, nowDate);
      }
    }),
  );
  const liveCount = quotes.filter((q) => q.source === "live").length;
  const payload: MarketsPayload = {
    quotes,
    source: liveCount === quotes.length ? "live" : liveCount === 0 ? "simulated" : "mixed",
    fetchedAt: new Date(now).toISOString(),
  };
  if (liveCount === 0) {
    log.warn("markets feed running on simulated fallback", { reason: "yahoo unreachable" });
  }
  cache = { at: now, payload };
  return c.json(payload);
});
