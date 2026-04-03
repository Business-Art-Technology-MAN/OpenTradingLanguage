/**
 * Graph IR ↔ React Flow — execution topology for OTL feed + shader chains.
 */

import type { Edge, Node } from "@xyflow/react";
import type { GraphDocumentIr, GraphEdgeIr, GraphNodeIr } from "./graphIr";
import { compileGraphToManifest } from "./graphIr";
import {
  isAnalyticsNode,
  isOutputSinkNode,
  isPortfolioNode,
  isShaderParamNode,
  type ParsedManifest,
} from "./manifest";

const NODE_W = 168;
const GAP = 36;

export type FlowNodeData = {
  graphType: "feed" | "shader" | "portfolio" | "output_sink" | "analytics";
  params: Record<string, string>;
};

/** True for OTL surface/shader layers (not host portfolio/output nodes). */
function isOtlShaderLayer(m: ParsedManifest, id: string): boolean {
  const n = m.nodes.find((x) => x.id === id);
  return n ? isShaderParamNode(n) : false;
}

function isDataFeedKey(m: ParsedManifest, id: string): boolean {
  return Object.prototype.hasOwnProperty.call(m.dataSources, id);
}

/** No edge across segment boundaries (OTL shader → next feed). */
function shouldAddOrderEdge(m: ParsedManifest, fromId: string, toId: string): boolean {
  if (isOtlShaderLayer(m, fromId) && isDataFeedKey(m, toId)) return false;
  return true;
}

/** Build Graph IR from manifest (feed + shader steps in execution order). */
export function parsedManifestToGraphDocument(m: ParsedManifest): GraphDocumentIr {
  const nodes: GraphNodeIr[] = [];
  for (const id of m.executionOrder) {
    if (m.dataSources[id]) {
      nodes.push({ id, type: "feed", params: { csv_path: m.dataSources[id] } });
    } else {
      const sn = m.nodes.find((n) => n.id === id);
      if (!sn) continue;
      if (isPortfolioNode(sn)) {
        nodes.push({ id, type: "portfolio", params: { ...sn.params } });
      } else if (isOutputSinkNode(sn)) {
        nodes.push({ id, type: "output_sink", params: { ...sn.params } });
      } else if (isAnalyticsNode(sn)) {
        nodes.push({ id, type: "analytics", params: { ...sn.params } });
      } else {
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
    if (!shouldAddOrderEdge(m, a, b)) continue;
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

/**
 * OTL_Core segments are [feed, then non-feed steps until the next feed]. Each feed must
 * have at least one shader with osl_file *after* it and *before* the next feed.
 *
 * A single DFS from one root can order a second feed after shaders that belong to the
 * first feed (e.g. feed_3 → sh → pf → sh_2 → feed), leaving the last feed with no
 * shaders. We instead walk forward from each feed in x-order, BFS along directed edges,
 * and never traverse *into* another feed node — so the second feed starts its own
 * segment after the first feed's reachable chain (e.g. feed_3, sh, pf, feed, sh_2).
 */
function executionOrderFromFlow(
  nodeIds: string[],
  rfEdges: Array<{ source: string; target: string }>,
  nodesByX: Map<string, number>,
  feedIds: Set<string>,
): string[] {
  const set = new Set(nodeIds);
  const adj = new Map<string, string[]>();
  for (const e of rfEdges) {
    if (!set.has(e.source) || !set.has(e.target)) continue;
    if (!adj.has(e.source)) adj.set(e.source, []);
    adj.get(e.source)!.push(e.target);
  }
  for (const k of adj.keys()) {
    adj.get(k)!.sort((a, b) => (nodesByX.get(a) ?? 0) - (nodesByX.get(b) ?? 0));
  }

  const sortedFeeds = [...feedIds].filter((id) => set.has(id)).sort(
    (a, b) => (nodesByX.get(a) ?? 0) - (nodesByX.get(b) ?? 0),
  );

  const visited = new Set<string>();
  const order: string[] = [];

  for (const f of sortedFeeds) {
    order.push(f);
    visited.add(f);
    const queue: string[] = [f];
    while (queue.length) {
      const u = queue.shift()!;
      for (const v of adj.get(u) ?? []) {
        if (feedIds.has(v) && v !== f) {
          continue;
        }
        if (visited.has(v)) continue;
        visited.add(v);
        order.push(v);
        queue.push(v);
      }
    }
  }

  const rest = nodeIds.filter((id) => !visited.has(id)).sort(
    (a, b) => (nodesByX.get(a) ?? 0) - (nodesByX.get(b) ?? 0),
  );
  order.push(...rest);
  return order;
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
  const feedIds = new Set(
    nodes
      .filter((n) => (n.data as FlowNodeData).graphType === "feed")
      .map((n) => n.id),
  );

  let executionOrder: string[];
  if (rfEdges.length === 0 && nodeIds.length > 0) {
    executionOrder = [...nodeIds].sort((a, b) => (byX.get(a) ?? 0) - (byX.get(b) ?? 0));
  } else {
    executionOrder = executionOrderFromFlow(nodeIds, rfEdges, byX, feedIds);
  }

  const irNodes: GraphNodeIr[] = [];
  for (const n of nodes) {
    const d = n.data as FlowNodeData;
    if (d.graphType === "feed") {
      irNodes.push({ id: n.id, type: "feed", params: { ...d.params } });
    } else if (d.graphType === "portfolio") {
      irNodes.push({ id: n.id, type: "portfolio", params: { ...d.params } });
    } else if (d.graphType === "output_sink") {
      irNodes.push({ id: n.id, type: "output_sink", params: { ...d.params } });
    } else if (d.graphType === "analytics") {
      irNodes.push({ id: n.id, type: "analytics", params: { ...d.params } });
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
    const type =
      n.type === "feed"
        ? "flowFeed"
        : n.type === "portfolio"
          ? "flowPortfolio"
          : n.type === "output_sink"
            ? "flowOutputSink"
            : n.type === "analytics"
              ? "flowAnalytics"
              : "flowShader";
    const data: FlowNodeData = {
      graphType:
        n.type === "feed"
          ? "feed"
          : n.type === "portfolio"
            ? "portfolio"
            : n.type === "output_sink"
              ? "output_sink"
              : n.type === "analytics"
                ? "analytics"
                : "shader",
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
