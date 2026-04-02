# SPDX-License-Identifier: BSD-3-Clause
"""Graph IR v1 — editable graph document compiled to ExecutionManifest."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from marketlab.manifest.schema import GetAttributeBinding, ProbeTarget


@dataclass
class GraphEdge:
    """Directed dataflow edge (v1: optional; compiler may ignore)."""

    from_node: str
    from_port: str
    to_node: str
    to_port: str


@dataclass
class GraphNode:
    """One node instance; `type` selects a registry entry."""

    id: str
    type: str
    params: dict[str, str] = field(default_factory=dict)


@dataclass
class GraphDocument:
    """Graph IR v1 — strategy metadata + ordered nodes + optional OTL extras."""

    graph_version: str
    strategy_name: str
    version: str
    execution_order: list[str]
    nodes: list[GraphNode]
    edges: list[GraphEdge] = field(default_factory=list)
    getattribute_bindings: list[GetAttributeBinding] = field(default_factory=list)
    probe_targets: list[ProbeTarget] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        out: dict[str, Any] = {
            "graph_version": self.graph_version,
            "strategy_name": self.strategy_name,
            "version": self.version,
            "execution_order": list(self.execution_order),
            "nodes": [
                {"id": n.id, "type": n.type, "params": dict(n.params)} for n in self.nodes
            ],
            "edges": [
                {
                    "from_node": e.from_node,
                    "from_port": e.from_port,
                    "to_node": e.to_node,
                    "to_port": e.to_port,
                }
                for e in self.edges
            ],
            "getattribute_bindings": [
                {
                    "shader_node_id": b.shader_node_id,
                    "sink_socket": b.sink_socket,
                    "upstream_node_id": b.upstream_node_id,
                    "source_socket": b.source_socket,
                    "kind": b.kind,
                    "stream_id": b.stream_id,
                }
                for b in self.getattribute_bindings
            ],
            "probe_targets": [
                {
                    "probe_node_id": p.probe_node_id,
                    "upstream_node_id": p.upstream_node_id,
                    "source_socket": p.source_socket,
                    "sink_socket": p.sink_socket,
                    "log": p.log,
                }
                for p in self.probe_targets
            ],
        }
        return out


def graph_document_from_dict(d: dict[str, Any]) -> GraphDocument:
    """Parse Graph IR v1 from a JSON-like dict; raises ValueError on missing fields."""

    gv = d.get("graph_version")
    if not isinstance(gv, str) or not gv.strip():
        raise ValueError("graph_version must be a non-empty string")
    sn = d.get("strategy_name")
    if not isinstance(sn, str):
        raise ValueError("strategy_name must be a string")
    ver = d.get("version")
    if not isinstance(ver, str):
        raise ValueError("version must be a string")
    eo = d.get("execution_order")
    if not isinstance(eo, list) or not all(isinstance(x, str) for x in eo):
        raise ValueError("execution_order must be a list of strings")
    raw_nodes = d.get("nodes")
    if not isinstance(raw_nodes, list):
        raise ValueError("nodes must be a list")
    nodes: list[GraphNode] = []
    for item in raw_nodes:
        if not isinstance(item, dict):
            raise ValueError("each node must be an object")
        nid = item.get("id")
        ntype = item.get("type")
        if not isinstance(nid, str) or not isinstance(ntype, str):
            raise ValueError("each node needs string id and type")
        praw = item.get("params")
        if praw is None:
            params: dict[str, str] = {}
        elif isinstance(praw, dict):
            params = {str(k): str(v) for k, v in praw.items()}
        else:
            raise ValueError("node.params must be an object of strings")
        nodes.append(GraphNode(id=nid, type=ntype, params=params))

    edges: list[GraphEdge] = []
    raw_edges = d.get("edges")
    if raw_edges is not None:
        if not isinstance(raw_edges, list):
            raise ValueError("edges must be a list")
        for e in raw_edges:
            if not isinstance(e, dict):
                raise ValueError("each edge must be an object")
            edges.append(
                GraphEdge(
                    from_node=str(e.get("from_node", "")),
                    from_port=str(e.get("from_port", "")),
                    to_node=str(e.get("to_node", "")),
                    to_port=str(e.get("to_port", "")),
                )
            )

    bindings: list[GetAttributeBinding] = []
    raw_b = d.get("getattribute_bindings")
    if raw_b is not None:
        if not isinstance(raw_b, list):
            raise ValueError("getattribute_bindings must be a list")
        for b in raw_b:
            if not isinstance(b, dict):
                continue
            bindings.append(
                GetAttributeBinding(
                    shader_node_id=str(b.get("shader_node_id", "")),
                    sink_socket=str(b.get("sink_socket", "")),
                    upstream_node_id=str(b.get("upstream_node_id", "")),
                    source_socket=str(b.get("source_socket", "")),
                    kind=str(b.get("kind", "")),
                    stream_id=str(b.get("stream_id", "")),
                )
            )

    probes: list[ProbeTarget] = []
    raw_p = d.get("probe_targets")
    if raw_p is not None:
        if not isinstance(raw_p, list):
            raise ValueError("probe_targets must be a list")
        for t in raw_p:
            if not isinstance(t, dict):
                continue
            log = True
            if "log" in t and isinstance(t["log"], bool):
                log = t["log"]
            probes.append(
                ProbeTarget(
                    probe_node_id=str(t.get("probe_node_id", "")),
                    upstream_node_id=str(t.get("upstream_node_id", "")),
                    source_socket=str(t.get("source_socket", "")),
                    sink_socket=str(t.get("sink_socket", "")),
                    log=log,
                )
            )

    return GraphDocument(
        graph_version=gv.strip(),
        strategy_name=sn,
        version=ver,
        execution_order=list(eo),
        nodes=nodes,
        edges=edges,
        getattribute_bindings=bindings,
        probe_targets=probes,
    )
