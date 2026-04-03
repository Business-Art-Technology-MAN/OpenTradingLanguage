# SPDX-License-Identifier: BSD-3-Clause
"""Node type registry for Graph IR — ids, backends, required params."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class NodeTypeDef:
    """Registered node kind for Graph IR v1."""

    id: str
    backend: str  # "otl" | "python" | "native" (documentary; orchestrator uses later)
    description: str
    required_params: frozenset[str]


# v1: feed + shader cover OTL_Core manifest mapping.
# Python preprocess nodes run in the graph orchestrator before OTL_Core (Phase 3).
NODE_TYPES: dict[str, NodeTypeDef] = {
    "feed": NodeTypeDef(
        id="feed",
        backend="otl",
        description="Market CSV feed; maps to data_sources[id] = csv_path.",
        required_params=frozenset({"csv_path"}),
    ),
    "shader": NodeTypeDef(
        id="shader",
        backend="otl",
        description="Manifest nodes[] row; maps to family/node_type/scope and optional osl_file + extra params. "
        "OTL surface shaders need osl_file at runtime; host rows (e.g. family=host) may omit it.",
        required_params=frozenset({"family", "node_type", "scope"}),
    ),
    "align_merge": NodeTypeDef(
        id="align_merge",
        backend="python",
        description="Inner-join two OTL 3-column CSVs on unix_ts; writes out_csv under workdir.",
        required_params=frozenset({"left_csv", "right_csv", "out_csv"}),
    ),
    "session_filter": NodeTypeDef(
        id="session_filter",
        backend="python",
        description="Filter rows by local session window (timezone + HH:MM). Optional weekdays_only.",
        required_params=frozenset(
            {"in_csv", "out_csv", "timezone", "session_start", "session_end"}
        ),
    ),
}


def get_node_type(type_id: str) -> NodeTypeDef:
    if type_id not in NODE_TYPES:
        keys = ", ".join(sorted(NODE_TYPES))
        raise ValueError(f"unknown node type {type_id!r}; known: {keys}")
    return NODE_TYPES[type_id]


def validate_node_params(type_id: str, params: dict[str, str]) -> None:
    """Raise ValueError if required params are missing."""

    spec = get_node_type(type_id)
    missing = spec.required_params - params.keys()
    if missing:
        raise ValueError(f"node type {type_id!r} missing params: {sorted(missing)}")
