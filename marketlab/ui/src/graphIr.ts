/**
 * Graph IR v1 — same semantics as `marketlab.graph` (Python). JSON uses snake_case
 * keys matching `GraphDocument.to_dict()` in graph/ir.py.
 */

import type { ParsedManifest } from "./manifest";

export type GraphNodeIr = {
  id: string;
  type: string;
  params: Record<string, string>;
};

export type GraphEdgeIr = {
  fromNode: string;
  fromPort: string;
  toNode: string;
  toPort: string;
};

export type GraphDocumentIr = {
  graphVersion: string;
  strategyName: string;
  version: string;
  executionOrder: string[];
  nodes: GraphNodeIr[];
  edges: GraphEdgeIr[];
  getattributeBindings: ParsedManifest["getattributeBindings"];
  probeTargets: ParsedManifest["probeTargets"];
};

/** Graph IR / React Flow shader node param keys — not OSL tunables. */
export const SHADER_GRAPH_RESERVED_KEYS = [
  "family",
  "node_type",
  "scope",
  "osl_file",
] as const;

const SHADER_RESERVED = new Set<string>(SHADER_GRAPH_RESERVED_KEYS);

function asStr(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

export type ParseGraphResult =
  | { ok: true; doc: GraphDocumentIr }
  | { ok: false; errors: string[] };

/** Parse Graph IR JSON (snake_case, aligned with Python `graph_document_from_dict`). */
export function parseGraphJson(text: string): ParseGraphResult {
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
    return { ok: false, errors: ["Graph IR root must be a JSON object."] };
  }
  const o = root as Record<string, unknown>;
  const gv = asStr(o.graph_version)?.trim();
  if (!gv) {
    return { ok: false, errors: ['Graph IR requires string "graph_version".'] };
  }
  const sn = asStr(o.strategy_name) ?? "";
  const ver = asStr(o.version) ?? "";
  const eo = o.execution_order;
  if (!Array.isArray(eo) || !eo.every((x) => typeof x === "string")) {
    return { ok: false, errors: ['Graph IR requires "execution_order" as string[].'] };
  }
  const executionOrder = eo as string[];
  const rawNodes = o.nodes;
  if (!Array.isArray(rawNodes)) {
    return { ok: false, errors: ['Graph IR requires "nodes" array.'] };
  }
  const nodes: GraphNodeIr[] = [];
  for (const item of rawNodes) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, errors: ["Each graph node must be an object."] };
    }
    const r = item as Record<string, unknown>;
    const id = asStr(r.id)?.trim() ?? "";
    const typ = asStr(r.type)?.trim() ?? "";
    if (!id || !typ) {
      return { ok: false, errors: ["Each graph node needs non-empty id and type."] };
    }
    const pr = r.params;
    const params: Record<string, string> = {};
    if (pr !== undefined && pr !== null) {
      if (typeof pr !== "object" || Array.isArray(pr)) {
        return { ok: false, errors: [`Node "${id}": params must be an object.`] };
      }
      for (const [k, v] of Object.entries(pr)) {
        if (typeof v === "string") params[k] = v;
        else if (typeof v === "number" && Number.isFinite(v)) params[k] = String(v);
        else if (typeof v === "boolean") params[k] = v ? "1" : "0";
        else
          return {
            ok: false,
            errors: [`Node "${id}": param "${k}" must be a string or coercible scalar.`],
          };
      }
    }
    nodes.push({ id, type: typ, params });
  }

  const edges: GraphEdgeIr[] = [];
  if (o.edges !== undefined && o.edges !== null) {
    if (!Array.isArray(o.edges)) {
      return { ok: false, errors: ['"edges" must be an array when present.'] };
    }
    for (const e of o.edges) {
      if (e === null || typeof e !== "object" || Array.isArray(e)) continue;
      const r = e as Record<string, unknown>;
      edges.push({
        fromNode: asStr(r.from_node) ?? "",
        fromPort: asStr(r.from_port) ?? "",
        toNode: asStr(r.to_node) ?? "",
        toPort: asStr(r.to_port) ?? "",
      });
    }
  }

  const getattributeBindings: ParsedManifest["getattributeBindings"] = [];
  if (Array.isArray(o.getattribute_bindings)) {
    for (const b of o.getattribute_bindings) {
      if (b === null || typeof b !== "object" || Array.isArray(b)) continue;
      const r = b as Record<string, unknown>;
      getattributeBindings.push({
        shaderNodeId: asStr(r.shader_node_id) ?? "",
        sinkSocket: asStr(r.sink_socket) ?? "",
        upstreamNodeId: asStr(r.upstream_node_id) ?? "",
        sourceSocket: asStr(r.source_socket) ?? "",
        kind: asStr(r.kind) ?? "",
        streamId: asStr(r.stream_id) ?? "",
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
        probeNodeId: asStr(r.probe_node_id) ?? "",
        upstreamNodeId: asStr(r.upstream_node_id) ?? "",
        sourceSocket: asStr(r.source_socket) ?? "",
        sinkSocket: asStr(r.sink_socket) ?? "",
        log,
      });
    }
  }

  return {
    ok: true,
    doc: {
      graphVersion: gv,
      strategyName: sn,
      version: ver,
      executionOrder,
      nodes,
      edges,
      getattributeBindings,
      probeTargets,
    },
  };
}

function validateNodeParams(typeId: string, params: Record<string, string>): void {
  if (typeId === "feed") {
    if (!params.csv_path?.trim()) throw new Error('feed node requires param "csv_path".');
    return;
  }
  if (typeId === "shader") {
    for (const k of SHADER_GRAPH_RESERVED_KEYS) {
      if (!params[k]?.trim()) throw new Error(`shader node requires param "${k}".`);
    }
    return;
  }
  if (typeId === "portfolio" || typeId === "output_sink" || typeId === "analytics") {
    return;
  }
  throw new Error(`unknown node type "${typeId}"`);
}

/** Graph IR v1 → ParsedManifest (OTL execution manifest shape). */
export function compileGraphToManifest(doc: GraphDocumentIr): ParsedManifest {
  if (doc.graphVersion !== "1") {
    throw new Error(`unsupported graph_version "${doc.graphVersion}" (expected "1")`);
  }

  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  if (byId.size !== doc.nodes.length) {
    throw new Error("duplicate node id in graph");
  }

  const dataSources: Record<string, string> = {};
  const manifestNodes: ParsedManifest["nodes"] = [];

  for (const stepId of doc.executionOrder) {
    const node = byId.get(stepId);
    if (!node) {
      throw new Error(`execution_order references unknown node id "${stepId}"`);
    }
    validateNodeParams(node.type, node.params);

    if (node.type === "feed") {
      dataSources[node.id] = node.params.csv_path!;
    } else if (node.type === "shader") {
      const p = node.params;
      const extra: Record<string, string> = {};
      for (const [k, v] of Object.entries(p)) {
        if (!SHADER_RESERVED.has(k)) extra[k] = v;
      }
      manifestNodes.push({
        id: node.id,
        family: p.family!,
        nodeType: p.node_type!,
        scope: p.scope!,
        oslFile: p.osl_file!.length > 0 ? p.osl_file : undefined,
        params: extra,
      });
    } else if (node.type === "portfolio") {
      manifestNodes.push({
        id: node.id,
        family: "host",
        nodeType: "portfolio",
        scope: node.params.scope?.trim() || "global",
        params: { ...node.params },
      });
    } else if (node.type === "output_sink") {
      manifestNodes.push({
        id: node.id,
        family: "host",
        nodeType: "output_sink",
        scope: node.params.scope?.trim() || "global",
        params: { ...node.params },
      });
    } else if (node.type === "analytics") {
      manifestNodes.push({
        id: node.id,
        family: "host",
        nodeType: "analytics",
        scope: node.params.scope?.trim() || "global",
        params: { ...node.params },
      });
    } else {
      throw new Error(`unsupported node type "${node.type}" for compile`);
    }
  }

  return {
    strategyName: doc.strategyName,
    version: doc.version,
    executionOrder: [...doc.executionOrder],
    nodes: manifestNodes,
    dataSources,
    getattributeBindings: doc.getattributeBindings.map((b) => ({ ...b })),
    probeTargets: doc.probeTargets.map((p) => ({ ...p })),
  };
}

/** ParsedManifest → Graph IR v1 (inverse of compile when graph is feed+shader only). */
export function manifestToGraph(m: ParsedManifest): GraphDocumentIr {
  const feeds = { ...m.dataSources };
  const shaders = new Map(m.nodes.map((n) => [n.id, n]));
  const orderSet = new Set(m.executionOrder);
  for (const k of Object.keys(feeds)) {
    if (!orderSet.has(k)) {
      throw new Error(
        `data_sources key "${k}" must appear in execution_order for Graph IR export`,
      );
    }
  }
  for (const sn of m.nodes) {
    if (!orderSet.has(sn.id)) {
      throw new Error(
        `node "${sn.id}" must appear in execution_order for Graph IR export`,
      );
    }
  }

  const nodes: GraphNodeIr[] = [];
  for (const oid of m.executionOrder) {
    if (Object.prototype.hasOwnProperty.call(feeds, oid)) {
      nodes.push({
        id: oid,
        type: "feed",
        params: { csv_path: feeds[oid]! },
      });
    } else if (shaders.has(oid)) {
      const sn = shaders.get(oid)!;
      if (sn.nodeType === "portfolio") {
        nodes.push({ id: oid, type: "portfolio", params: { ...sn.params } });
      } else if (sn.nodeType === "output_sink") {
        nodes.push({ id: oid, type: "output_sink", params: { ...sn.params } });
      } else if (sn.nodeType === "analytics") {
        nodes.push({ id: oid, type: "analytics", params: { ...sn.params } });
      } else {
        const params: Record<string, string> = {
          family: sn.family,
          node_type: sn.nodeType,
          scope: sn.scope,
        };
        if (sn.oslFile != null && sn.oslFile.length > 0) params.osl_file = sn.oslFile;
        Object.assign(params, sn.params);
        nodes.push({ id: oid, type: "shader", params });
      }
    } else {
      throw new Error(`execution_order step "${oid}" not in data_sources or nodes`);
    }
  }

  return {
    graphVersion: "1",
    strategyName: m.strategyName,
    version: m.version,
    executionOrder: [...m.executionOrder],
    nodes,
    edges: [],
    getattributeBindings: m.getattributeBindings.map((b) => ({ ...b })),
    probeTargets: m.probeTargets.map((p) => ({ ...p })),
  };
}

/** Serialize Graph IR for disk (snake_case JSON, matches Python). */
export function graphDocumentToJson(doc: GraphDocumentIr): string {
  const obj: Record<string, unknown> = {
    graph_version: doc.graphVersion,
    strategy_name: doc.strategyName,
    version: doc.version,
    execution_order: [...doc.executionOrder],
    nodes: doc.nodes.map((n) => ({
      id: n.id,
      type: n.type,
      params: { ...n.params },
    })),
    edges: doc.edges.map((e) => ({
      from_node: e.fromNode,
      from_port: e.fromPort,
      to_node: e.toNode,
      to_port: e.toPort,
    })),
    getattribute_bindings: doc.getattributeBindings.map((b) => ({
      shader_node_id: b.shaderNodeId,
      sink_socket: b.sinkSocket,
      upstream_node_id: b.upstreamNodeId,
      source_socket: b.sourceSocket,
      kind: b.kind,
      stream_id: b.streamId,
    })),
    probe_targets: doc.probeTargets.map((p) => ({
      probe_node_id: p.probeNodeId,
      upstream_node_id: p.upstreamNodeId,
      source_socket: p.sourceSocket,
      sink_socket: p.sinkSocket,
      log: p.log,
    })),
  };
  return `${JSON.stringify(obj, null, 2)}\n`;
}

/** True if parsed JSON object looks like Graph IR v1 (has graph_version). */
export function isGraphIrRoot(obj: unknown): boolean {
  return (
    obj !== null &&
    typeof obj === "object" &&
    !Array.isArray(obj) &&
    typeof (obj as Record<string, unknown>).graph_version === "string"
  );
}
