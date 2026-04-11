# SPDX-License-Identifier: BSD-3-Clause

import json
from pathlib import Path

from marketlab.graph import (
    GraphDocument,
    GraphEdge,
    GraphNode,
    compile_graph_to_manifest,
    manifest_to_graph,
)
from marketlab.graph.ir import graph_document_from_dict
from marketlab.manifest import ShaderLayerConnection, execution_manifest_from_dict


def test_compile_and_roundtrip_graph():
    doc = GraphDocument(
        graph_version="1",
        strategy_name="s",
        version="1",
        execution_order=["f1", "n1"],
        nodes=[
            GraphNode("f1", "feed", {"csv_path": "a.csv"}),
            GraphNode(
                "n1",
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
    m = compile_graph_to_manifest(doc)
    assert m.strategy_name == "s"
    assert m.execution_order == ["f1", "n1"]
    assert m.data_sources == {"f1": "a.csv"}
    assert len(m.nodes) == 1
    assert m.nodes[0].id == "n1"
    assert m.nodes[0].osl_file == "x.osl"

    back = manifest_to_graph(m)
    assert back == doc


def test_graph_document_equality_roundtrip_feed_shader_only():
    """Phase 1 contract: OTL feed + shader graph nodes round-trip to an identical GraphDocument."""
    doc = GraphDocument(
        graph_version="1",
        strategy_name="pure",
        version="3",
        execution_order=["feed_a", "sh_a"],
        nodes=[
            GraphNode("feed_a", "feed", {"csv_path": "in.csv"}),
            GraphNode(
                "sh_a",
                "shader",
                {
                    "family": "shader",
                    "node_type": "surface",
                    "scope": "global",
                    "osl_file": "s.osl",
                    "gain": "1.5",
                },
            ),
        ],
        edges=[],
    )
    m = compile_graph_to_manifest(doc)
    back = manifest_to_graph(m)
    assert back == doc
    assert compile_graph_to_manifest(back) == m


def test_graph_json_parse_and_dict_roundtrip():
    raw = {
        "graph_version": "1",
        "strategy_name": "g",
        "version": "2",
        "execution_order": ["feed_a"],
        "nodes": [{"id": "feed_a", "type": "feed", "params": {"csv_path": "z.csv"}}],
        "edges": [],
    }
    doc = graph_document_from_dict(raw)
    d2 = doc.to_dict()
    assert d2["graph_version"] == "1"
    assert d2["nodes"][0]["type"] == "feed"


def test_minimal_fixture_manifest_graph_roundtrip():
    p = Path(__file__).resolve().parent.parent / "testdata" / "minimal_manifest.json"
    data = json.loads(p.read_text(encoding="utf-8"))
    m = execution_manifest_from_dict(data)
    g = manifest_to_graph(m)
    m2 = compile_graph_to_manifest(g)
    assert m2 == m


def test_minimal_graph_json_file_matches_manifest_fixture():
    root = Path(__file__).resolve().parent.parent / "testdata"
    m_path = root / "minimal_manifest.json"
    g_path = root / "minimal.graph.json"
    m = execution_manifest_from_dict(json.loads(m_path.read_text(encoding="utf-8")))
    doc = graph_document_from_dict(json.loads(g_path.read_text(encoding="utf-8")))
    m_from_graph = compile_graph_to_manifest(doc)
    assert m_from_graph == m


def test_stack_graph_compiles_layer_connection_and_roundtrips():
    doc = GraphDocument(
        graph_version="1",
        strategy_name="minimal_stack_fixture",
        version="1",
        execution_order=["corn_data_feeder", "stk_a", "stk_b"],
        nodes=[
            GraphNode("corn_data_feeder", "feed", {"csv_path": "minimal_feed.csv"}),
            GraphNode(
                "stk_a",
                "shader",
                {
                    "family": "shader",
                    "node_type": "surface",
                    "scope": "global",
                    "osl_file": "otl_stack_a.osl",
                },
            ),
            GraphNode(
                "stk_b",
                "shader",
                {
                    "family": "shader",
                    "node_type": "surface",
                    "scope": "global",
                    "osl_file": "otl_stack_b.osl",
                },
            ),
        ],
        edges=[
            GraphEdge(
                from_node="stk_a",
                from_port="out",
                to_node="stk_b",
                to_port="cin",
            ),
        ],
    )
    m = compile_graph_to_manifest(doc)
    assert m.shader_layer_connections == [
        ShaderLayerConnection(
            from_layer_id="stk_a",
            to_layer_id="stk_b",
            from_socket="out",
            to_socket="cin",
        )
    ]
    back = manifest_to_graph(m)
    assert back == doc


def test_minimal_stack_manifest_json_roundtrip():
    p = Path(__file__).resolve().parent.parent / "testdata" / "minimal_stack_manifest.json"
    data = json.loads(p.read_text(encoding="utf-8"))
    m = execution_manifest_from_dict(data)
    assert m.shader_layer_connections == []
    g = manifest_to_graph(m)
    m2 = compile_graph_to_manifest(g)
    assert m2 == m


def test_registry_rejects_unknown_type():
    doc = GraphDocument(
        graph_version="1",
        strategy_name="s",
        version="1",
        execution_order=["x"],
        nodes=[GraphNode("x", "not_a_real_type", {})],
    )
    try:
        compile_graph_to_manifest(doc)
    except ValueError as e:
        assert "unknown node type" in str(e) or "missing params" in str(e)
    else:
        raise AssertionError("expected ValueError")
