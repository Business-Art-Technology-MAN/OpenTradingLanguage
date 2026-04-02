/**
 * Graph IR ↔ React Flow — execution topology for OTL feed + shader chains.
 */

import type { Edge, Node } from "@xyflow/react";
import type { GraphDocumentIr, GraphEdgeIr, GraphNodeIr } from "./graphIr";
import { compileGraphToManifest } from "./graphIr";
import type { ParsedManifest } from "./manifest";

const NODE_W = 168;
const GAP = 36;

export type FlowNodeData = {
  graphType: "feed" | "shader";
  params: Record<string, string>;
};

/** Build Graph IR from manifest (feed + shader steps in execution order). */
export function parsedManifestToGraphDocument(m: ParsedManifest): GraphDocumentIr {
  const nodes: GraphNodeIr[] = [];
  for (const id of m.executionOrder) {
    if (m.dataSources[id]) {
      nodes.push({ id, type: "feed", params: { csv_path: m.dataSources[id] } });
    } else {
      const sn = m.nodes.find((n) => n.id === id);
      if (sn) {
        const params: Record<string, string> = {
          family: sn.family,
          node_type: sn.nodeType,
          scope: sn.scope,
        };
        if (sn.oslFile) params.osl_file = sn.oslFile;
        Object.assign(params, sn.params);
        nodes.push({ id, type: "shader", params });
      }
    }
  }
  const edges: GraphEdgeIr[] = [];
  for (let i = 0; i < m.executionOrder.length - 1; i++) {
    const a = m.executionOrder[i]!;
    const b = m.executionOrder[i + 1]!;
    edges.push({ fromNode: a, fromPort: "out", toNode: b, toPort: "in" });
  }
  return {
    graphVersion: "1",
    strategyName: m.strategyName,
    version: m.version,
    executionOrder: [...m.executionOrder],
    nodes,
    edges,
    getattributeBindings: m.getattributeBindings.map((b) => ({ ...b })),
    probeTargets: m.probeTargets.map((p) => ({ ...p })),
  };
}

function executionOrderFromFlow(
  nodeIds: string[],
  rfEdges: Array<{ source: string; target: string }>,
  nodesByX: Map<string, number>,
): string[] {
  const set = new Set(nodeIds);
  const incoming = new Map<string, number>();
  for (const id of nodeIds) incoming.set(id, 0);
  for (const e of rfEdges) {
    if (set.has(e.source) && set.has(e.target)) {
      incoming.set(e.target, (incoming.get(e.target) ?? 0) + 1);
    }
  }
  const queue = [...nodeIds]
    .filter((id) => (incoming.get(id) ?? 0) === 0)
    .sort((a, b) => (nodesByX.get(a) ?? 0) - (nodesByX.get(b) ?? 0));
  const out: string[] = [];
  const adj = new Map<string, string[]>();
  for (const e of rfEdges) {
    if (!set.has(e.source) || !set.has(e.target)) continue;
    if (!adj.has(e.source)) adj.set(e.source, []);
    adj.get(e.source)!.push(e.target);
  }
  for (const k of adj.keys()) adj.get(k)!.sort((a, b) => (nodesByX.get(a) ?? 0) - (nodesByX.get(b) ?? 0));
  while (queue.length) {
    const n = queue.shift()!;
    out.push(n);
    for (const t of adj.get(n) ?? []) {
      const d = (incoming.get(t) ?? 0) - 1;
      incoming.set(t, d);
      if (d === 0) queue.push(t);
    }
    queue.sort((a, b) => (nodesByX.get(a) ?? 0) - (nodesByX.get(b) ?? 0));
  }
  if (out.length < nodeIds.length) {
    const seen = new Set(out);
    for (const id of [...nodeIds].sort(
      (a, b) => (nodesByX.get(a) ?? 0) - (nodesByX.get(b) ?? 0),
    )) {
      if (!seen.has(id)) out.push(id);
    }
  }
  return out;
}

/** React Flow state → Graph IR → compile check. */
export function flowToParsedManifest(
  nodes: Node[],
  edges: Edge[],
  meta: Pick<
    ParsedManifest,
    "strategyName" | "version" | "getattributeBindings" | "probeTargets"
  >,
): ParsedManifest {
  const nodeIds = nodes.map((n) => n.id);
  const byX = new Map(nodes.map((n) => [n.id, n.position.x]));
  const rfEdges = edges.map((e) => ({ source: e.source, target: e.target }));

  let executionOrder: string[];
  if (rfEdges.length === 0 && nodeIds.length > 0) {
    executionOrder = [...nodeIds].sort((a, b) => (byX.get(a) ?? 0) - (byX.get(b) ?? 0));
  } else {
    executionOrder = executionOrderFromFlow(nodeIds, rfEdges, byX);
  }

  const irNodes: GraphNodeIr[] = [];
  for (const n of nodes) {
    const d = n.data as FlowNodeData;
    if (d.graphType === "feed") {
      irNodes.push({ id: n.id, type: "feed", params: { ...d.params } });
    } else {
      irNodes.push({ id: n.id, type: "shader", params: { ...d.params } });
    }
  }

  const irEdges: GraphEdgeIr[] = edges.map((e) => ({
    fromNode: e.source,
    fromPort: e.sourceHandle ?? "out",
    toNode: e.target,
    toPort: e.targetHandle ?? "in",
  }));

  const doc: GraphDocumentIr = {
    graphVersion: "1",
    strategyName: meta.strategyName,
    version: meta.version,
    executionOrder,
    nodes: irNodes,
    edges: irEdges,
    getattributeBindings: meta.getattributeBindings.map((b) => ({ ...b })),
    probeTargets: meta.probeTargets.map((p) => ({ ...p })),
  };

  return compileGraphToManifest(doc);
}

export function graphDocumentToFlowNodes(
  doc: GraphDocumentIr,
  posById: Map<string, { x: number; y: number }>,
): Node[] {
  const y = 72;
  return doc.nodes.map((n, i) => {
    const defaultX = 32 + i * (NODE_W + GAP);
    const pos = posById.get(n.id) ?? { x: defaultX, y };
    const type = n.type === "feed" ? "flowFeed" : "flowShader";
    const data: FlowNodeData = {
      graphType: n.type === "feed" ? "feed" : "shader",
      params: { ...n.params },
    };
    return {
      id: n.id,
      type,
      position: pos,
      data,
    };
  });
}

export function graphDocumentToFlowEdges(doc: GraphDocumentIr): Edge[] {
  return doc.edges.map((e, i) => ({
    id: `e${i}-${e.fromNode}-${e.toNode}`,
    source: e.fromNode,
    target: e.toNode,
    sourceHandle: "out",
    targetHandle: "in",
  }));
}
