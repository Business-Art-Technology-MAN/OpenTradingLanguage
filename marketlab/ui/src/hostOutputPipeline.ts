/**
 * Post-OTL host pipeline: filter multi-asset signals CSV by shader layer_id,
 * write portfolio artifacts, then materialize output_sink files.
 */

/** Exported for analytics / other host tools parsing OTL CSV. */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (c === '"') {
      inQ = !inQ;
      continue;
    }
    if (!inQ && c === ",") {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += c;
  }
  out.push(cur);
  return out;
}

/** Rows whose `layer_id` column matches one of `layerIds` (OSL shader node ids). */
export function filterSignalsCsvByLayerIds(csvText: string, layerIds: string[]): string {
  const want = new Set(layerIds.map((s) => s.trim()).filter(Boolean));
  if (want.size === 0) return csvText;

  const lines = csvText.split(/\r?\n/);
  if (lines.length === 0) return csvText;

  const header = splitCsvLine(lines[0]!);
  const layerIdx = header.findIndex((h) => h.trim() === "layer_id");
  if (layerIdx < 0) return csvText;

  const kept: string[] = [lines[0]!];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]!;
    if (!line.trim()) continue;
    const cols = splitCsvLine(line);
    const lid = (cols[layerIdx] ?? "").trim();
    if (want.has(lid)) kept.push(line);
  }
  return kept.join("\n") + (kept.length > 1 ? "\n" : "");
}

import type { ParsedManifest } from "./manifest";
import { isOutputSinkNode, isPortfolioNode } from "./manifest";

function orderIndex(m: ParsedManifest, id: string): number {
  const i = m.executionOrder.indexOf(id);
  return i < 0 ? 9999 : i;
}

/**
 * After OTL wrote `otlCsvText`, build portfolio artifacts and output_sink files.
 * Returns a map of node id → CSV text for downstream (e.g. preview).
 */
export function runHostOutputPipeline(
  m: ParsedManifest,
  otlCsvText: string,
): { texts: Map<string, string>; warnings: string[] } {
  const texts = new Map<string, string>();
  const warnings: string[] = [];
  texts.set("otl", otlCsvText);

  // One CSV slice per OTL shader node id (layer_id) so analytics `source_node` can name e.g. `sh_spy`.
  for (const n of m.nodes) {
    if (n.family === "shader" && n.oslFile != null && n.oslFile.length > 0) {
      texts.set(n.id, filterSignalsCsvByLayerIds(otlCsvText, [n.id]));
    }
  }

  const portfolios = m.nodes
    .filter((n) => isPortfolioNode(n))
    .sort((a, b) => orderIndex(m, a.id) - orderIndex(m, b.id));

  for (const p of portfolios) {
    const ids =
      p.params.upstream_ids
        ?.split(",")
        .map((s) => s.trim())
        .filter(Boolean) ?? [];
    const srcKey = (p.params.source_key ?? "otl").trim() || "otl";
    const base = texts.get(srcKey);
    if (!base) {
      warnings.push(`Portfolio "${p.id}": unknown source "${srcKey}" — skipped.`);
      continue;
    }
    const merged = filterSignalsCsvByLayerIds(base, ids);
    texts.set(p.id, merged);
  }

  const sinks = m.nodes
    .filter((n) => isOutputSinkNode(n))
    .sort((a, b) => orderIndex(m, a.id) - orderIndex(m, b.id));

  for (const s of sinks) {
    const src = (s.params.source_node ?? "").trim();
    const key = !src || src === "otl" ? "otl" : src;
    const body = texts.get(key);
    if (body === undefined) {
      warnings.push(`Output "${s.id}": unknown source_node "${key}" — skipped.`);
      continue;
    }
    texts.set(`sink:${s.id}`, body);
  }

  return { texts, warnings };
}

export function getSinkWritePayloads(
  m: ParsedManifest,
  texts: Map<string, string>,
): Array<{ relativePath: string; contents: string }> {
  const out: Array<{ relativePath: string; contents: string }> = [];
  for (const n of m.nodes) {
    if (!isOutputSinkNode(n)) continue;
    const rel = n.params.file_path?.trim();
    if (!rel) continue;
    const body = texts.get(`sink:${n.id}`);
    if (body === undefined) continue;
    out.push({ relativePath: rel, contents: body });
  }
  return out;
}

export function getPortfolioWritePayloads(
  m: ParsedManifest,
  texts: Map<string, string>,
): Array<{ nodeId: string; relativePath: string; contents: string }> {
  const out: Array<{ nodeId: string; relativePath: string; contents: string }> = [];
  for (const n of m.nodes) {
    if (!isPortfolioNode(n)) continue;
    const rel =
      n.params.artifact_path?.trim() ||
      `signals/${n.id}_portfolio.csv`;
    const body = texts.get(n.id);
    if (body === undefined) continue;
    out.push({ nodeId: n.id, relativePath: rel, contents: body });
  }
  return out;
}
