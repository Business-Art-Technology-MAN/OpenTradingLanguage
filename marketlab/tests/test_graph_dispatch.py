# SPDX-License-Identifier: BSD-3-Clause

import json
from pathlib import Path

import pytest

from marketlab.graph import GraphDocument, GraphNode, compile_graph_to_manifest
from marketlab.graph.dispatch import dispatch_graph_to_manifest
from marketlab.graph.ir import graph_document_from_dict


def test_compile_rejects_align_merge_without_dispatch() -> None:
    doc = GraphDocument(
        graph_version="1",
        strategy_name="s",
        version="1",
        execution_order=["m", "f", "sh"],
        nodes=[
            GraphNode(
                "m",
                "align_merge",
                {"left_csv": "a.csv", "right_csv": "b.csv", "out_csv": "c.csv"},
            ),
            GraphNode("f", "feed", {"csv_path": "c.csv"}),
            GraphNode(
                "sh",
                "shader",
                {
                    "family": "shader",
                    "node_type": "surface",
                    "scope": "global",
                    "osl_file": "x.osl",
                },
            ),
        ],
    )
    with pytest.raises(ValueError, match="unsupported node type"):
        compile_graph_to_manifest(doc)


def test_dispatch_merge_then_manifest_matches_two_feed_fixture(tmp_path: Path) -> None:
    root = Path(__file__).resolve().parent.parent / "testdata"
    for name in (
        "otl3col_feed_a.csv",
        "otl3col_feed_b.csv",
    ):
        (tmp_path / name).write_text((root / name).read_text(encoding="utf-8"), encoding="utf-8")

    gpath = root / "phase3_two_feed.graph.json"
    doc = graph_document_from_dict(json.loads(gpath.read_text(encoding="utf-8")))
    m = dispatch_graph_to_manifest(tmp_path, doc)
    assert m.strategy_name == "phase3_two_feed_graph"
    assert m.data_sources["feed_merged"] == "merged_feed_otl.csv"
    assert m.execution_order == ["feed_merged", "sh"]
    assert (tmp_path / "merged_feed_otl.csv").is_file()
