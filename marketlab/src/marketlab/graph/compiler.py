# SPDX-License-Identifier: BSD-3-Clause
"""Compile Graph IR → ExecutionManifest; inverse for round-trip tests."""

from __future__ import annotations

from marketlab.graph.ir import GraphDocument, GraphEdge, GraphNode
from marketlab.graph.registry import validate_node_params
from marketlab.manifest.schema import ExecutionManifest, ManifestNode, ShaderLayerConnection

_SHADER_RESERVED = frozenset({"family", "node_type", "scope", "osl_file"})


def _feed_ids_from_graph(doc: GraphDocument) -> set[str]:
    return {n.id for n in doc.nodes if n.type == "feed"}


def _shader_ids_from_graph(doc: GraphDocument) -> set[str]:
    return {n.id for n in doc.nodes if n.type == "shader"}


def _segment_shader_stacks(
    execution_order: list[str], feeds: set[str], shaders: set[str]
) -> list[list[str]]:
    """Ordered shader ids per feed segment (matches otl_run segment planning)."""

    segments: list[list[str]] = []
    i = 0
    n = len(execution_order)
    while i < n:
        step = execution_order[i]
        if step not in feeds:
            i += 1
            continue
        i += 1
        seg: list[str] = []
        while i < n and execution_order[i] not in feeds:
            sid = execution_order[i]
            if sid in shaders:
                seg.append(sid)
            i += 1
        if seg:
            segments.append(seg)
    return segments


def _shader_layer_connections_from_graph(doc: GraphDocument) -> list[ShaderLayerConnection]:
    """Emit id-based layer links for graph edges between consecutive segment shaders."""

    feeds = _feed_ids_from_graph(doc)
    shaders = _shader_ids_from_graph(doc)
    if not doc.edges:
        return []
    segs = _segment_shader_stacks(doc.execution_order, feeds, shaders)
    out: list[ShaderLayerConnection] = []
    edge_index: dict[tuple[str, str], GraphEdge] = {}
    for e in doc.edges:
        edge_index[(e.from_node, e.to_node)] = e

    for seg in segs:
        for li in range(len(seg) - 1):
            a, b = seg[li], seg[li + 1]
            e = edge_index.get((a, b))
            if e is None:
                continue
            out.append(
                ShaderLayerConnection(
                    from_layer_id=a,
                    to_layer_id=b,
                    from_socket=e.from_port,
                    to_socket=e.to_port,
                )
            )
    return out


def _segment_shader_stacks_from_manifest(
    execution_order: list[str], data_sources: dict[str, str], shader_ids: set[str]
) -> list[list[str]]:
    feeds = set(data_sources.keys())
    return _segment_shader_stacks(execution_order, feeds, shader_ids)


def _flat_consecutive_shader_pairs(segments: list[list[str]]) -> list[tuple[str, str]]:
    pairs: list[tuple[str, str]] = []
    for seg in segments:
        for i in range(len(seg) - 1):
            pairs.append((seg[i], seg[i + 1]))
    return pairs


def _edges_from_manifest_layer_connections(m: ExecutionManifest) -> list[GraphEdge]:
    shader_ids = {n.id for n in m.nodes}
    segs = _segment_shader_stacks_from_manifest(
        m.execution_order, m.data_sources, shader_ids
    )
    pairs = _flat_consecutive_shader_pairs(segs)
    if not m.shader_layer_connections:
        return []

    edges: list[GraphEdge] = []
    pos_i = 0
    for c in m.shader_layer_connections:
        if c.from_layer_id or c.to_layer_id:
            edges.append(
                GraphEdge(
                    from_node=c.from_layer_id,
                    from_port=c.from_socket,
                    to_node=c.to_layer_id,
                    to_port=c.to_socket,
                )
            )
        else:
            if pos_i >= len(pairs):
                raise ValueError(
                    "shader_layer_connections positional entry exceeds consecutive layer pairs"
                )
            a, b = pairs[pos_i]
            pos_i += 1
            edges.append(
                GraphEdge(
                    from_node=a,
                    from_port=c.from_socket,
                    to_node=b,
                    to_port=c.to_socket,
                )
            )
    return edges


def compile_graph_to_manifest(doc: GraphDocument) -> ExecutionManifest:
    """Project Graph IR v1 onto OTL ExecutionManifest."""

    if doc.graph_version != "1":
        raise ValueError(f"unsupported graph_version {doc.graph_version!r} (expected '1')")

    by_id: dict[str, GraphNode] = {n.id: n for n in doc.nodes}
    if len(by_id) != len(doc.nodes):
        raise ValueError("duplicate node id in graph")

    data_sources: dict[str, str] = {}
    manifest_nodes: list[ManifestNode] = []

    for step_id in doc.execution_order:
        node = by_id.get(step_id)
        if node is None:
            raise ValueError(f"execution_order references unknown node id {step_id!r}")
        validate_node_params(node.type, node.params)

        if node.type == "feed":
            data_sources[node.id] = node.params["csv_path"]
        elif node.type == "shader":
            extra = {k: v for k, v in node.params.items() if k not in _SHADER_RESERVED}
            manifest_nodes.append(
                ManifestNode(
                    id=node.id,
                    family=node.params["family"],
                    node_type=node.params["node_type"],
                    scope=node.params["scope"],
                    osl_file=node.params.get("osl_file"),
                    params=extra,
                )
            )
        else:
            raise ValueError(f"unsupported node type {node.type!r} for compile")

    return ExecutionManifest(
        strategy_name=doc.strategy_name,
        version=doc.version,
        execution_order=list(doc.execution_order),
        nodes=manifest_nodes,
        getattribute_bindings=list(doc.getattribute_bindings),
        data_sources=data_sources,
        probe_targets=list(doc.probe_targets),
        shader_layer_connections=_shader_layer_connections_from_graph(doc),
    )


def manifest_to_graph(m: ExecutionManifest) -> GraphDocument:
    """Lift ExecutionManifest to Graph IR v1 (feeds + shaders only)."""

    feeds = dict(m.data_sources)
    shaders = {n.id: n for n in m.nodes}
    order_set = set(m.execution_order)
    for k in feeds:
        if k not in order_set:
            raise ValueError(
                f"data_sources key {k!r} must appear in execution_order for Graph IR v1"
            )
    for sn in m.nodes:
        if sn.id not in order_set:
            raise ValueError(
                f"shader node {sn.id!r} must appear in execution_order for Graph IR v1"
            )

    graph_nodes: list[GraphNode] = []

    for oid in m.execution_order:
        if oid in feeds:
            graph_nodes.append(
                GraphNode(id=oid, type="feed", params={"csv_path": feeds[oid]})
            )
        elif oid in shaders:
            sn = shaders[oid]
            p: dict[str, str] = {
                "family": sn.family,
                "node_type": sn.node_type,
                "scope": sn.scope,
            }
            if sn.osl_file:
                p["osl_file"] = sn.osl_file
            p.update(sn.params)
            graph_nodes.append(GraphNode(id=oid, type="shader", params=p))
        else:
            raise ValueError(
                f"execution_order step {oid!r} not found in data_sources or nodes"
            )

    return GraphDocument(
        graph_version="1",
        strategy_name=m.strategy_name,
        version=m.version,
        execution_order=list(m.execution_order),
        nodes=graph_nodes,
        edges=_edges_from_manifest_layer_connections(m),
        getattribute_bindings=list(m.getattribute_bindings),
        probe_targets=list(m.probe_targets),
    )
