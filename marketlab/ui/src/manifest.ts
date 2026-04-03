/**
 * Execution manifest JSON — aligned with otl::ManifestLoader (ManifestLoader.cpp).
 */

export type ManifestNode = {
  id: string;
  family: string;
  nodeType: string;
  scope: string;
  oslFile?: string;
  /** OTL shader / layer parameters (string values in JSON, same as ManifestLoader). */
  params: Record<string, string>;
};

export type GraphNodeDisplay = {
  id: string;
  title: string;
  subtitle: string;
  kind: "shader" | "feed" | "other";
};

export type GraphEdgeDisplay = {
  from: string;
  to: string;
  label?: string;
  style: "binding" | "order" | "probe";
};

export type ParsedManifest = {
  strategyName: string;
  version: string;
  executionOrder: string[];
  nodes: ManifestNode[];
  dataSources: Record<string, string>;
  getattributeBindings: Array<{
    shaderNodeId: string;
    sinkSocket: string;
    upstreamNodeId: string;
    sourceSocket: string;
    kind: string;
    streamId: string;
  }>;
  probeTargets: Array<{
    probeNodeId: string;
    upstreamNodeId: string;
    sourceSocket: string;
    sinkSocket: string;
    log: boolean;
  }>;
};

export type ParseResult =
  | { ok: true; manifest: ParsedManifest; warnings: string[] }
  | { ok: false; errors: string[] };

/** Minimal valid manifest for “new file” and in-memory editing. */
export function createEmptyManifest(): ParsedManifest {
  return {
    strategyName: "untitled_strategy",
    version: "1",
    executionOrder: [],
    nodes: [],
    dataSources: {},
    getattributeBindings: [],
    probeTargets: [],
  };
}

/** True if `id` is a data feed key and not a row in `nodes`. */
export function isFeedOnlyId(m: ParsedManifest, id: string): boolean {
  if (!Object.prototype.hasOwnProperty.call(m.dataSources, id)) return false;
  return !m.nodes.some((n) => n.id === id);
}

/** Unique id with base prefix (e.g. `sh`, `sh_2`). */
export function uniqueNodeId(m: ParsedManifest, base: string): string {
  const all = collectAllNodeIds(m);
  const clean = base.replace(/[^a-zA-Z0-9_]/g, "_") || "node";
  if (!all.has(clean)) return clean;
  let i = 2;
  while (all.has(`${clean}_${i}`)) i += 1;
  return `${clean}_${i}`;
}

export function addShaderNodeToManifest(
  m: ParsedManifest,
  id: string,
  oslFileRelative: string,
): void {
  m.nodes.push({
    id,
    family: "shader",
    nodeType: "surface",
    scope: "global",
    oslFile: oslFileRelative,
    params: {},
  });
  if (!m.executionOrder.includes(id)) m.executionOrder.push(id);
}

export function addFeedToManifest(
  m: ParsedManifest,
  id: string,
  csvRelativePath: string,
): void {
  m.dataSources[id] = csvRelativePath;
  if (!m.executionOrder.includes(id)) m.executionOrder.unshift(id);
}

export function removeNodeOrFeedFromManifest(m: ParsedManifest, id: string): void {
  m.nodes = m.nodes.filter((n) => n.id !== id);
  delete m.dataSources[id];
  m.executionOrder = m.executionOrder.filter((x) => x !== id);
  m.getattributeBindings = m.getattributeBindings.filter(
    (b) => b.shaderNodeId !== id && b.upstreamNodeId !== id,
  );
  m.probeTargets = m.probeTargets.filter(
    (p) => p.probeNodeId !== id && p.upstreamNodeId !== id,
  );
}

export function moveExecutionOrder(
  m: ParsedManifest,
  index: number,
  direction: -1 | 1,
): void {
  const j = index + direction;
  if (j < 0 || j >= m.executionOrder.length) return;
  const o = m.executionOrder;
  const t = o[index]!;
  o[index] = o[j]!;
  o[j] = t;
}

function asString(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

export function parseManifestJson(text: string): ParseResult {
  let root: unknown;
  try {
    root = JSON.parse(text) as unknown;
  } catch (e) {
    return {
      ok: false,
      errors: [`Invalid JSON: ${e instanceof Error ? e.message : String(e)}`],
    };
  }

  if (root === null || typeof root !== "object" || Array.isArray(root)) {
    return { ok: false, errors: ["Manifest root must be a JSON object."] };
  }

  const o = root as Record<string, unknown>;
  const warnings: string[] = [];

  const strategyName = asString(o.strategy_name) ?? "";
  const version = asString(o.version) ?? "";
  if (!strategyName.trim()) warnings.push('Missing or empty "strategy_name".');
  if (!version.trim()) warnings.push('Missing or empty "version".');

  const executionOrder: string[] = [];
  if (Array.isArray(o.execution_order)) {
    for (const x of o.execution_order) {
      if (typeof x === "string" && x.length > 0) executionOrder.push(x);
    }
  } else if (o.execution_order !== undefined) {
    warnings.push('"execution_order" should be an array of strings.');
  }

  const nodes: ManifestNode[] = [];
  const seenIds = new Set<string>();
  if (Array.isArray(o.nodes)) {
    for (const n of o.nodes) {
      if (n === null || typeof n !== "object" || Array.isArray(n)) continue;
      const r = n as Record<string, unknown>;
      const id = asString(r.id)?.trim() ?? "";
      if (!id) {
        warnings.push("Skipped a manifest node with no id.");
        continue;
      }
      if (seenIds.has(id)) warnings.push(`Duplicate node id in "nodes": ${id}`);
      seenIds.add(id);
      let oslFile: string | undefined;
      if (r.osl_file !== null && r.osl_file !== undefined) {
        if (typeof r.osl_file === "string") oslFile = r.osl_file;
        else warnings.push(`Node "${id}": osl_file should be a string.`);
      }
      const params: Record<string, string> = {};
      if (r.params !== null && r.params !== undefined) {
        if (typeof r.params === "object" && !Array.isArray(r.params)) {
          for (const [k, v] of Object.entries(r.params)) {
            if (typeof v === "string") params[k] = v;
            else if (typeof v === "number" && Number.isFinite(v))
              params[k] = String(v);
            else if (typeof v === "boolean") params[k] = v ? "1" : "0";
            else
              warnings.push(
                `Node "${id}" param "${k}": value must be a string (or coercible).`,
              );
          }
        } else {
          warnings.push(`Node "${id}": "params" should be an object of strings.`);
        }
      }
      nodes.push({
        id,
        family: asString(r.family) ?? "",
        nodeType: asString(r.node_type) ?? "",
        scope: asString(r.scope) ?? "",
        oslFile,
        params,
      });
    }
  }

  const dataSources: Record<string, string> = {};
  if (o.data_sources !== null && o.data_sources !== undefined) {
    if (typeof o.data_sources === "object" && !Array.isArray(o.data_sources)) {
      for (const [k, v] of Object.entries(o.data_sources)) {
        if (typeof v === "string") dataSources[k] = v;
      }
    } else {
      warnings.push('"data_sources" should be an object of string paths.');
    }
  }

  const getattributeBindings: ParsedManifest["getattributeBindings"] = [];
  if (Array.isArray(o.getattribute_bindings)) {
    for (const b of o.getattribute_bindings) {
      if (b === null || typeof b !== "object" || Array.isArray(b)) continue;
      const r = b as Record<string, unknown>;
      getattributeBindings.push({
        shaderNodeId: asString(r.shader_node_id) ?? "",
        sinkSocket: asString(r.sink_socket) ?? "",
        upstreamNodeId: asString(r.upstream_node_id) ?? "",
        sourceSocket: asString(r.source_socket) ?? "",
        kind: asString(r.kind) ?? "",
        streamId: asString(r.stream_id) ?? "",
      });
    }
  }

  const probeTargets: ParsedManifest["probeTargets"] = [];
  if (Array.isArray(o.probe_targets)) {
    for (const t of o.probe_targets) {
      if (t === null || typeof t !== "object" || Array.isArray(t)) continue;
      const r = t as Record<string, unknown>;
      let log = true;
      if (r.log !== undefined && typeof r.log === "boolean") log = r.log;
      probeTargets.push({
        probeNodeId: asString(r.probe_node_id) ?? "",
        upstreamNodeId: asString(r.upstream_node_id) ?? "",
        sourceSocket: asString(r.source_socket) ?? "",
        sinkSocket: asString(r.sink_socket) ?? "",
        log,
      });
    }
  }

  const manifest: ParsedManifest = {
    strategyName,
    version,
    executionOrder,
    nodes,
    dataSources,
    getattributeBindings,
    probeTargets,
  };

  const graphWarnings = validateAndAugmentWarnings(manifest);
  warnings.push(...graphWarnings);

  return { ok: true, manifest, warnings };
}

function validateAndAugmentWarnings(m: ParsedManifest): string[] {
  const w: string[] = [];
  const nodeIds = new Set(m.nodes.map((n) => n.id));
  for (const k of Object.keys(m.dataSources)) nodeIds.add(k);

  for (const step of m.executionOrder) {
    if (!nodeIds.has(step)) {
      w.push(
        `execution_order references "${step}" but there is no matching node id or data_sources key.`,
      );
    }
  }

  for (const b of m.getattributeBindings) {
    if (!b.shaderNodeId || !b.upstreamNodeId) {
      w.push("A getattribute_binding entry is missing shader_node_id or upstream_node_id.");
    }
  }
  for (const p of m.probeTargets) {
    if (!p.probeNodeId || !p.upstreamNodeId) {
      w.push("A probe_target entry is missing probe_node_id or upstream_node_id.");
    }
  }

  return w;
}

/** Collect every node id that should appear in the graph. */
export function collectAllNodeIds(m: ParsedManifest): Set<string> {
  const ids = new Set<string>();
  for (const n of m.nodes) ids.add(n.id);
  for (const k of Object.keys(m.dataSources)) ids.add(k);
  for (const step of m.executionOrder) ids.add(step);
  for (const b of m.getattributeBindings) {
    if (b.shaderNodeId) ids.add(b.shaderNodeId);
    if (b.upstreamNodeId) ids.add(b.upstreamNodeId);
  }
  for (const p of m.probeTargets) {
    if (p.probeNodeId) ids.add(p.probeNodeId);
    if (p.upstreamNodeId) ids.add(p.upstreamNodeId);
  }
  return ids;
}

function orderedNodeIds(m: ParsedManifest, allIds: Set<string>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of m.executionOrder) {
    if (allIds.has(id) && !seen.has(id)) {
      out.push(id);
      seen.add(id);
    }
  }
  const rest = [...allIds].filter((id) => !seen.has(id)).sort();
  return out.concat(rest);
}

function nodeMeta(
  id: string,
  m: ParsedManifest,
): { title: string; subtitle: string; kind: GraphNodeDisplay["kind"] } {
  const fromList = m.nodes.find((n) => n.id === id);
  if (fromList) {
    const fam = fromList.family || "node";
    const nt = fromList.nodeType || "";
    if (isPortfolioNode(fromList)) {
      const mode = fromList.params.mode ?? "concat";
      return { title: id, subtitle: `portfolio · ${mode}`, kind: "other" };
    }
    if (isOutputSinkNode(fromList)) {
      const fp = fromList.params.file_path ?? "";
      return {
        title: id,
        subtitle: fp.length > 36 ? `${fp.slice(0, 33)}…` : fp || "output sink",
        kind: "other",
      };
    }
    if (isAnalyticsNode(fromList)) {
      const col = fromList.params.return_column ?? "out_0";
      return { title: id, subtitle: `analytics · ${col}`, kind: "other" };
    }
    const sub =
      fromList.oslFile != null && fromList.oslFile.length > 0
        ? fromList.oslFile
        : [fam, nt].filter(Boolean).join(" · ");
    const kind: GraphNodeDisplay["kind"] =
      fam === "shader" ||
      nt.includes("shader") ||
      nt === "surface" ||
      fam.includes("shader")
        ? "shader"
        : "other";
    return { title: id, subtitle: sub, kind };
  }
  if (Object.prototype.hasOwnProperty.call(m.dataSources, id)) {
    const path = m.dataSources[id] ?? "";
    return {
      title: id,
      subtitle: path.length > 40 ? `${path.slice(0, 37)}…` : path,
      kind: "feed",
    };
  }
  return { title: id, subtitle: "referenced", kind: "other" };
}

/** Build read-only graph nodes and edges for SVG rendering. */
export function buildGraphModel(m: ParsedManifest): {
  nodes: GraphNodeDisplay[];
  edges: GraphEdgeDisplay[];
} {
  const allIds = collectAllNodeIds(m);
  const order = orderedNodeIds(m, allIds);

  const nodes: GraphNodeDisplay[] = order.map((id) => {
    const meta = nodeMeta(id, m);
    return { id, ...meta };
  });

  const edges: GraphEdgeDisplay[] = [];
  const idSet = new Set(order);

  for (let i = 0; i < m.executionOrder.length - 1; i++) {
    const a = m.executionOrder[i]!;
    const b = m.executionOrder[i + 1]!;
    if (idSet.has(a) && idSet.has(b)) {
      edges.push({ from: a, to: b, style: "order" });
    }
  }

  for (const b of m.getattributeBindings) {
    if (!b.upstreamNodeId || !b.shaderNodeId) continue;
    if (!idSet.has(b.upstreamNodeId) || !idSet.has(b.shaderNodeId)) continue;
    const label =
      b.streamId ||
      [b.sourceSocket, b.sinkSocket].filter(Boolean).join(" → ") ||
      undefined;
    edges.push({
      from: b.upstreamNodeId,
      to: b.shaderNodeId,
      label,
      style: "binding",
    });
  }

  for (const p of m.probeTargets) {
    if (!p.upstreamNodeId || !p.probeNodeId) continue;
    if (!idSet.has(p.upstreamNodeId) || !idSet.has(p.probeNodeId)) continue;
    edges.push({
      from: p.upstreamNodeId,
      to: p.probeNodeId,
      label: "probe",
      style: "probe",
    });
  }

  const seen = new Set<string>();
  const deduped: GraphEdgeDisplay[] = [];
  for (const e of edges) {
    const k = `${e.from}|${e.to}|${e.style}`;
    if (seen.has(k)) continue;
    seen.add(k);
    deduped.push(e);
  }

  return { nodes, edges: deduped };
}

/** Nodes that expose OSL parameters in the manifest (shader / surface layers). */
export function isShaderParamNode(n: ManifestNode): boolean {
  const fam = n.family.toLowerCase();
  const nt = n.nodeType.toLowerCase();
  return fam === "shader" || nt.includes("shader") || nt === "surface";
}

/** Host-side portfolio aggregation (multi-asset signals → one artifact). */
export function isPortfolioNode(n: ManifestNode): boolean {
  return n.nodeType === "portfolio";
}

/** Persist OTL or portfolio CSV to a manifest-relative path (sink). */
export function isOutputSinkNode(n: ManifestNode): boolean {
  return n.nodeType === "output_sink";
}

/** Host-side analytics / visualization (post-OTL, reads portfolio or OTL CSV). */
export function isAnalyticsNode(n: ManifestNode): boolean {
  return n.nodeType === "analytics";
}

export function addPortfolioNodeToManifest(m: ParsedManifest, id: string): void {
  m.nodes.push({
    id,
    family: "host",
    nodeType: "portfolio",
    scope: "global",
    params: {
      mode: "concat",
      upstream_ids: "",
      artifact_path: "",
      source_key: "otl",
    },
  });
  if (!m.executionOrder.includes(id)) m.executionOrder.push(id);
}

export function addOutputSinkNodeToManifest(m: ParsedManifest, id: string): void {
  m.nodes.push({
    id,
    family: "host",
    nodeType: "output_sink",
    scope: "global",
    params: {
      file_path: "signals/output.csv",
      source_node: "",
    },
  });
  if (!m.executionOrder.includes(id)) m.executionOrder.push(id);
}

export function addAnalyticsNodeToManifest(m: ParsedManifest, id: string): void {
  m.nodes.push({
    id,
    family: "host",
    nodeType: "analytics",
    scope: "global",
    params: {
      source_node: "",
      return_column: "out_0",
      periods_per_year: "252",
      risk_free_annual: "0",
    },
  });
  if (!m.executionOrder.includes(id)) m.executionOrder.push(id);
}

/** Round-trip JSON for OTL_Core (matches marketlab.manifest.ExecutionManifest.to_dict shape). */
export function serializeManifestToJson(m: ParsedManifest): string {
  const obj: Record<string, unknown> = {
    strategy_name: m.strategyName,
    version: m.version,
    execution_order: [...m.executionOrder],
    nodes: m.nodes.map((n) => {
      const o: Record<string, unknown> = {
        id: n.id,
        family: n.family,
        node_type: n.nodeType,
        scope: n.scope,
      };
      if (n.oslFile != null && n.oslFile.length > 0) o.osl_file = n.oslFile;
      if (Object.keys(n.params).length > 0) o.params = { ...n.params };
      return o;
    }),
    graph_edges: [],
    socket_checks: [],
    getattribute_bindings: m.getattributeBindings.map((b) => ({
      shader_node_id: b.shaderNodeId,
      sink_socket: b.sinkSocket,
      upstream_node_id: b.upstreamNodeId,
      source_socket: b.sourceSocket,
      kind: b.kind,
      stream_id: b.streamId,
    })),
    data_sources: { ...m.dataSources },
    probe_targets: m.probeTargets.map((p) => ({
      probe_node_id: p.probeNodeId,
      upstream_node_id: p.upstreamNodeId,
      source_socket: p.sourceSocket,
      sink_socket: p.sinkSocket,
      log: p.log,
    })),
  };
  return `${JSON.stringify(obj, null, 2)}\n`;
}
