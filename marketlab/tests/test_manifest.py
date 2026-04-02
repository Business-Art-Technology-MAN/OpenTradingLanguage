# SPDX-License-Identifier: BSD-3-Clause

import json

from marketlab.manifest import ExecutionManifest, ManifestNode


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
