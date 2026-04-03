/**
 * Run analytics nodes after OTL + portfolio text map is available (same as output sinks).
 */

import type { AnalyticsSnapshot } from "./analyticsMetrics";
import { computeAnalyticsFromSignalsCsv } from "./analyticsMetrics";
import type { ParsedManifest } from "./manifest";
import { isAnalyticsNode } from "./manifest";

function orderIndex(m: ParsedManifest, id: string): number {
  const i = m.executionOrder.indexOf(id);
  return i < 0 ? 9999 : i;
}

export function runAnalyticsPipeline(
  m: ParsedManifest,
  texts: Map<string, string>,
): { results: Map<string, AnalyticsSnapshot>; warnings: string[] } {
  const results = new Map<string, AnalyticsSnapshot>();
  const warnings: string[] = [];

  const nodes = m.nodes
    .filter((n) => isAnalyticsNode(n))
    .sort((a, b) => orderIndex(m, a.id) - orderIndex(m, b.id));

  for (const n of nodes) {
    const src = (n.params.source_node ?? "").trim();
    const key = !src || src === "otl" ? "otl" : src;
    const body = texts.get(key);
    if (body === undefined) {
      warnings.push(`Analytics "${n.id}": unknown source_node "${key}" — skipped.`);
      continue;
    }
    const snap = computeAnalyticsFromSignalsCsv(body, n.params);
    if (snap) {
      if (snap.warning) warnings.push(`Analytics "${n.id}": ${snap.warning}`);
      results.set(n.id, snap);
    }
  }

  return { results, warnings };
}
