/**
 * Post-process OTL / portfolio signals CSV into wealth and risk metrics.
 * Assumes `return_column` holds per-period simple returns (not prices); extend here for new columns or models.
 */

import { splitCsvLine } from "./hostOutputPipeline";

export type AnalyticsMetrics = {
  /** Geometric mean annualized (CAGR-style) from wealth index. */
  annualizedReturn: number;
  /** Per-period return volatility, annualized. */
  annualizedVolatility: number;
  /** Excess return over risk-free / vol (annualized). */
  sharpeRatio: number;
  /** Max peak-to-trough decline on cumulative wealth (0..1). */
  maxDrawdown: number;
  nPeriods: number;
};

export type AnalyticsSnapshot = {
  metrics: AnalyticsMetrics;
  /** Cumulative wealth index starting at 1. */
  wealth: number[];
  /** Same length as wealth; tick_index when present else row order. */
  tickLabels: number[];
  warning?: string;
};

function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

function sampleStd(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  let s = 0;
  for (const x of xs) s += (x - m) ** 2;
  return Math.sqrt(s / (xs.length - 1));
}

function parseNum(s: string): number | null {
  const t = s.trim();
  if (!t) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

/**
 * Parse signals CSV, read `return_column` as simple per-period returns, sort by tick_index.
 */
export function computeAnalyticsFromSignalsCsv(
  csvText: string,
  params: Record<string, string>,
): AnalyticsSnapshot | null {
  const returnCol = (params.return_column ?? "out_0").trim() || "out_0";
  const ppy = Math.max(1, Math.round(Number(params.periods_per_year ?? "252") || 252));
  const rfAnnual = Number(params.risk_free_annual ?? "0");
  const rfPerPeriod = Number.isFinite(rfAnnual) ? rfAnnual / ppy : 0;

  const lines = csvText.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) {
    return null;
  }

  const header = splitCsvLine(lines[0]!);
  const hIdx = (name: string) => header.findIndex((h) => h.trim() === name);
  const tickIdx = hIdx("tick_index");
  const retIdx = hIdx(returnCol);
  if (retIdx < 0) {
    return {
      metrics: {
        annualizedReturn: 0,
        annualizedVolatility: 0,
        sharpeRatio: 0,
        maxDrawdown: 0,
        nPeriods: 0,
      },
      wealth: [],
      tickLabels: [],
      warning: `Column "${returnCol}" not found in CSV header.`,
    };
  }

  type Row = { tick: number; r: number };
  const rows: Row[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]!);
    const r = parseNum(cols[retIdx] ?? "");
    if (r === null) continue;
    let tick = i - 1;
    if (tickIdx >= 0) {
      const tv = parseNum(cols[tickIdx] ?? "");
      if (tv !== null) tick = Math.round(tv);
    }
    rows.push({ tick, r });
  }
  rows.sort((a, b) => a.tick - b.tick);

  const returns = rows.map((x) => x.r);
  const tickLabels = rows.map((x) => x.tick);
  const n = returns.length;
  if (n === 0) {
    return {
      metrics: {
        annualizedReturn: 0,
        annualizedVolatility: 0,
        sharpeRatio: 0,
        maxDrawdown: 0,
        nPeriods: 0,
      },
      wealth: [],
      tickLabels: [],
      warning: "No numeric rows in return column.",
    };
  }

  const wealth: number[] = [];
  let w = 1;
  for (const r of returns) {
    w *= 1 + r;
    wealth.push(w);
  }

  const vol = sampleStd(returns);
  const annualVol = vol * Math.sqrt(ppy);
  const meanR = mean(returns);
  const sharpe =
    vol > 1e-12 ? ((meanR - rfPerPeriod) / vol) * Math.sqrt(ppy) : 0;

  const totalR = wealth[wealth.length - 1]! - 1;
  const annRet = n > 0 ? Math.pow(1 + totalR, ppy / n) - 1 : 0;

  let peak = wealth[0] ?? 1;
  let maxDd = 0;
  for (const x of wealth) {
    if (x > peak) peak = x;
    if (peak > 0) {
      const dd = (peak - x) / peak;
      if (dd > maxDd) maxDd = dd;
    }
  }

  return {
    metrics: {
      annualizedReturn: annRet,
      annualizedVolatility: annualVol,
      sharpeRatio: sharpe,
      maxDrawdown: maxDd,
      nPeriods: n,
    },
    wealth,
    tickLabels,
  };
}
