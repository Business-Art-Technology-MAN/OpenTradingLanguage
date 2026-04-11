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
    #: Optional geometric prior when live feed data are missing/invalid (3 floats).
    fallback_vector: list[float] | None = None
    #: Optional 8-float multivector prior (Dual8 layout).
    fallback_multivector: list[float] | None = None


@dataclass
class ProbeTarget:
    probe_node_id: str
    upstream_node_id: str
    source_socket: str
    sink_socket: str
    log: bool = True


@dataclass
class ShaderLayerConnection:
    """Optional ConnectShaders wiring between consecutive OSL layers (manifest-global)."""

    from_layer_id: str = ""
    to_layer_id: str = ""
    from_socket: str = ""
    to_socket: str = ""


def _getattribute_binding_to_dict(b: GetAttributeBinding) -> dict[str, Any]:
    d: dict[str, Any] = {
        "shader_node_id": b.shader_node_id,
        "sink_socket": b.sink_socket,
        "upstream_node_id": b.upstream_node_id,
        "source_socket": b.source_socket,
        "kind": b.kind,
        "stream_id": b.stream_id,
    }
    if b.fallback_vector is not None:
        d["fallback_vector"] = list(b.fallback_vector)
    if b.fallback_multivector is not None:
        d["fallback_multivector"] = list(b.fallback_multivector)
    return d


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
    shader_layer_connections: list[ShaderLayerConnection] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        """Serialize for JSON; omits empty optional collections where harmless."""

        out: dict[str, Any] = {
            "strategy_name": self.strategy_name,
            "version": self.version,
            "execution_order": list(self.execution_order),
            "nodes": [],
            "graph_edges": [],
            "socket_checks": [],
            "getattribute_bindings": [
                _getattribute_binding_to_dict(b) for b in self.getattribute_bindings
            ],
            "data_sources": dict(self.data_sources),
            "probe_targets": [asdict(p) for p in self.probe_targets],
        }
        if self.shader_layer_connections:
            out["shader_layer_connections"] = []
            for c in self.shader_layer_connections:
                row: dict[str, Any] = {
                    "from_socket": c.from_socket,
                    "to_socket": c.to_socket,
                }
                if c.from_layer_id:
                    row["from"] = c.from_layer_id
                if c.to_layer_id:
                    row["to"] = c.to_layer_id
                out["shader_layer_connections"].append(row)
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
        fv: list[float] | None = None
        raw_fv = b.get("fallback_vector")
        if isinstance(raw_fv, list) and len(raw_fv) >= 3:
            try:
                fv = [float(raw_fv[0]), float(raw_fv[1]), float(raw_fv[2])]
            except (TypeError, ValueError):
                fv = None
        fm: list[float] | None = None
        raw_fm = b.get("fallback_multivector")
        if isinstance(raw_fm, list) and len(raw_fm) >= 8:
            try:
                fm = [float(raw_fm[i]) for i in range(8)]
            except (TypeError, ValueError):
                fm = None
        bindings.append(
            GetAttributeBinding(
                shader_node_id=str(b.get("shader_node_id", "")),
                sink_socket=str(b.get("sink_socket", "")),
                upstream_node_id=str(b.get("upstream_node_id", "")),
                source_socket=str(b.get("source_socket", "")),
                kind=str(b.get("kind", "")),
                stream_id=str(b.get("stream_id", "")),
                fallback_vector=fv,
                fallback_multivector=fm,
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

    layer_conns: list[ShaderLayerConnection] = []
    raw_slc = d.get("shader_layer_connections")
    if isinstance(raw_slc, list):
        for c in raw_slc:
            if not isinstance(c, dict):
                continue
            fl = str(c.get("from", "") or c.get("from_layer", "") or "")
            tl = str(c.get("to", "") or c.get("to_layer", "") or "")
            layer_conns.append(
                ShaderLayerConnection(
                    from_layer_id=fl,
                    to_layer_id=tl,
                    from_socket=str(c.get("from_socket", "")),
                    to_socket=str(c.get("to_socket", "")),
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
        shader_layer_connections=layer_conns,
    )
