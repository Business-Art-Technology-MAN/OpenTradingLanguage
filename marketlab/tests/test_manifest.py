# SPDX-License-Identifier: BSD-3-Clause

import json

from marketlab.manifest import (
    ExecutionManifest,
    ManifestNode,
    ShaderLayerConnection,
    execution_manifest_from_dict,
)


def test_execution_manifest_to_dict_roundtrip_keys():
    m = ExecutionManifest(
        strategy_name="t",
        version="1",
        execution_order=["a"],
        nodes=[
            ManifestNode(
                id="n1",
                family="shader",
                node_type="surface",
                scope="global",
                osl_file="x.osl",
            )
        ],
    )
    d = m.to_dict()
    assert d["strategy_name"] == "t"
    assert d["execution_order"] == ["a"]
    assert d["nodes"][0]["id"] == "n1"
    assert d["nodes"][0]["osl_file"] == "x.osl"
    json.dumps(d)  # valid JSON


def test_shader_layer_connections_roundtrip_dict():
    m = ExecutionManifest(
        strategy_name="t",
        version="1",
        execution_order=["f", "a", "b"],
        nodes=[
            ManifestNode(
                id="a",
                family="shader",
                node_type="surface",
                scope="global",
                osl_file="a.osl",
            ),
            ManifestNode(
                id="b",
                family="shader",
                node_type="surface",
                scope="global",
                osl_file="b.osl",
            ),
        ],
        data_sources={"f": "x.csv"},
        shader_layer_connections=[
            ShaderLayerConnection(
                from_layer_id="a",
                to_layer_id="b",
                from_socket="out",
                to_socket="cin",
            ),
        ],
    )
    d = m.to_dict()
    assert "shader_layer_connections" in d
    assert d["shader_layer_connections"][0]["from"] == "a"
    assert d["shader_layer_connections"][0]["to"] == "b"
    m2 = execution_manifest_from_dict(d)
    assert m2 == m
