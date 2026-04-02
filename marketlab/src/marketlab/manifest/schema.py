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
