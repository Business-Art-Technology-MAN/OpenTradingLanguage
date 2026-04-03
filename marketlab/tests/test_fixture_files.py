# SPDX-License-Identifier: BSD-3-Clause
"""Static checks for marketlab/testdata minimal OTL fixtures."""

import json
from pathlib import Path


def _testdata_dir() -> Path:
    return Path(__file__).resolve().parent.parent / "testdata"


def test_minimal_manifest_json_parses():
    p = _testdata_dir() / "minimal_manifest.json"
    assert p.is_file(), f"missing {p}"
    data = json.loads(p.read_text(encoding="utf-8"))
    assert data.get("strategy_name") == "minimal_fixture"
    assert "sh" in str(data.get("nodes", []))
    ds = data.get("data_sources", {})
    assert "corn_data_feeder" in ds
    assert ds["corn_data_feeder"] == "minimal_feed.csv"


def test_minimal_sidecar_files_exist():
    d = _testdata_dir()
    for name in ("minimal_manifest.json", "minimal_feed.csv", "minimal_shader.osl", "README.md"):
        assert (d / name).is_file(), f"missing {d / name}"


def test_minimal_feed_has_data_rows():
    text = (_testdata_dir() / "minimal_feed.csv").read_text(encoding="utf-8")
    lines = [ln.strip() for ln in text.splitlines() if ln.strip() and not ln.strip().startswith("#")]
    assert any(ln.lower().startswith("index,") for ln in lines)
    assert sum(1 for ln in lines if ln and not ln.lower().startswith("index,")) >= 1
