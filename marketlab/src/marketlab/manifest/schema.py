# SPDX-License-Identifier: BSD-3-Clause
"""ExecutionManifest JSON shape — keep in sync with src/otl_bridge/ManifestLoader.cpp."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any


@dataclass
class ManifestNode:
    id: str
    family: str = ""
    node_type: str = ""
    scope: str = ""
    osl_file: str | None = None
    params: dict[str, str] = field(default_factory=dict)


@dataclass
class GetAttributeBinding:
    shader_node_id: str
    sink_socket: str
    upstream_node_id: str
    source_socket: str
    kind: str = ""
    stream_id: str = ""


@dataclass
class ProbeTarget:
    probe_node_id: str
    upstream_node_id: str
    source_socket: str
    sink_socket: str
    log: bool = True


@dataclass
class ExecutionManifest:
    """Strategy manifest consumed by OTL_Core (JSON)."""

    strategy_name: str
    version: str
    execution_order: list[str]
    nodes: list[ManifestNode]
    getattribute_bindings: list[GetAttributeBinding] = field(default_factory=list)
    data_sources: dict[str, str] = field(default_factory=dict)
    probe_targets: list[ProbeTarget] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        """Serialize for JSON; omits empty optional collections where harmless."""

        out: dict[str, Any] = {
            "strategy_name": self.strategy_name,
            "version": self.version,
            "execution_order": list(self.execution_order),
            "nodes": [],
            "graph_edges": [],
            "socket_checks": [],
            "getattribute_bindings": [asdict(b) for b in self.getattribute_bindings],
            "data_sources": dict(self.data_sources),
            "probe_targets": [asdict(p) for p in self.probe_targets],
        }
        for n in self.nodes:
            d: dict[str, Any] = {
                "id": n.id,
                "family": n.family,
                "node_type": n.node_type,
                "scope": n.scope,
            }
            if n.osl_file is not None:
                d["osl_file"] = n.osl_file
            if n.params:
                d["params"] = dict(n.params)
            out["nodes"].append(d)
        return out


def execution_manifest_from_dict(d: dict[str, Any]) -> ExecutionManifest:
    """Parse OTL manifest JSON into ExecutionManifest (same fields as ManifestLoader)."""

    sn = d.get("strategy_name", "")
    ver = d.get("version", "")
    eo = d.get("execution_order", [])
    if not isinstance(eo, list):
        eo = []
    execution_order = [str(x) for x in eo]

    nodes: list[ManifestNode] = []
    for n in d.get("nodes", []):
        if not isinstance(n, dict):
            continue
        osl = n.get("osl_file")
        pr: dict[str, str] = {}
        raw_p = n.get("params")
        if isinstance(raw_p, dict):
            for k, v in raw_p.items():
                if isinstance(v, str):
                    pr[str(k)] = v
        nodes.append(
            ManifestNode(
                id=str(n.get("id", "")),
                family=str(n.get("family", "")),
                node_type=str(n.get("node_type", "")),
                scope=str(n.get("scope", "")),
                osl_file=str(osl) if osl is not None else None,
                params=pr,
            )
        )

    bindings: list[GetAttributeBinding] = []
    for b in d.get("getattribute_bindings", []):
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

    data_sources: dict[str, str] = {}
    ds = d.get("data_sources")
    if isinstance(ds, dict):
        for k, v in ds.items():
            if isinstance(v, str):
                data_sources[str(k)] = v

    probes: list[ProbeTarget] = []
    for t in d.get("probe_targets", []):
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

    return ExecutionManifest(
        strategy_name=str(sn) if sn is not None else "",
        version=str(ver) if ver is not None else "",
        execution_order=execution_order,
        nodes=nodes,
        getattribute_bindings=bindings,
        data_sources=data_sources,
        probe_targets=probes,
    )
