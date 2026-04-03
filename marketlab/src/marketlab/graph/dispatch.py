# SPDX-License-Identifier: BSD-3-Clause
"""Run Python preprocess nodes (align_merge, session_filter), then compile OTL manifest."""

from __future__ import annotations

from pathlib import Path

from marketlab.align.otl_merge import merge_inner_primary_otl_csv
from marketlab.align.session import filter_otl_csv_by_session
from marketlab.graph.compiler import compile_graph_to_manifest
from marketlab.graph.ir import GraphDocument, GraphNode
from marketlab.graph.registry import validate_node_params
from marketlab.manifest.schema import ExecutionManifest


def _by_id(doc: GraphDocument) -> dict[str, GraphNode]:
    return {n.id: n for n in doc.nodes}


def _otl_subgraph(doc: GraphDocument) -> GraphDocument:
    """Feed + shader nodes only, in original ``execution_order`` order."""

    by = _by_id(doc)
    otl_ids = {n.id for n in doc.nodes if n.type in ("feed", "shader")}
    eo = [x for x in doc.execution_order if x in otl_ids]
    nodes = [by[i] for i in eo]
    return GraphDocument(
        graph_version=doc.graph_version,
        strategy_name=doc.strategy_name,
        version=doc.version,
        execution_order=eo,
        nodes=nodes,
        edges=[],
        getattribute_bindings=list(doc.getattribute_bindings),
        probe_targets=list(doc.probe_targets),
    )


def execute_preprocess_steps(workdir: Path, doc: GraphDocument) -> None:
    """
    Run ``align_merge`` and ``session_filter`` nodes in ``execution_order``.

    Paths in node params are resolved **relative to workdir** unless absolute.
    """

    wd = workdir.resolve()
    by = _by_id(doc)
    for step_id in doc.execution_order:
        node = by.get(step_id)
        if node is None:
            raise ValueError(f"execution_order references unknown node id {step_id!r}")
        validate_node_params(node.type, node.params)

        if node.type == "feed" or node.type == "shader":
            continue
        if node.type == "align_merge":
            left = wd / node.params["left_csv"]
            right = wd / node.params["right_csv"]
            out = wd / node.params["out_csv"]
            n = merge_inner_primary_otl_csv(left, right, out)
            if n == 0:
                raise RuntimeError(
                    f"align_merge {node.id!r}: merge produced 0 rows "
                    f"(left={left}, right={right}, out={out})"
                )
        elif node.type == "session_filter":
            inp = wd / node.params["in_csv"]
            out = wd / node.params["out_csv"]
            tz = node.params["timezone"]
            start = node.params["session_start"]
            end = node.params["session_end"]
            wo = node.params.get("weekdays_only", "true").lower() in (
                "1",
                "true",
                "yes",
            )
            n = filter_otl_csv_by_session(
                inp,
                out,
                timezone=tz,
                session_start=start,
                session_end=end,
                weekdays_only=wo,
            )
            if n == 0:
                raise RuntimeError(
                    f"session_filter {node.id!r}: no rows kept "
                    f"(in={inp}, out={out})"
                )
        else:
            raise ValueError(
                f"unknown preprocess node type {node.type!r} "
                f"(expected align_merge or session_filter)"
            )


def dispatch_graph_to_manifest(
    workdir: Path | str,
    doc: GraphDocument,
) -> ExecutionManifest:
    """
    Execute Python alignment/session steps, then compile feed+shader nodes to
    :class:`ExecutionManifest`.
    """

    wd = Path(workdir)
    execute_preprocess_steps(wd, doc)
    sub = _otl_subgraph(doc)
    return compile_graph_to_manifest(sub)
