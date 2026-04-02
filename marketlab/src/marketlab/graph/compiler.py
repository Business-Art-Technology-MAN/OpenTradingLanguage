# SPDX-License-Identifier: BSD-3-Clause
"""Compile Graph IR → ExecutionManifest; inverse for round-trip tests."""

from __future__ import annotations

from marketlab.graph.ir import GraphDocument, GraphNode
from marketlab.graph.registry import validate_node_params
from marketlab.manifest.schema import ExecutionManifest, ManifestNode

_SHADER_RESERVED = frozenset({"family", "node_type", "scope", "osl_file"})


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
        edges=[],
        getattribute_bindings=list(m.getattribute_bindings),
        probe_targets=list(m.probe_targets),
    )
