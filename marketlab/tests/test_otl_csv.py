# SPDX-License-Identifier: BSD-3-Clause

from pathlib import Path

from marketlab.feeds.otl_csv import OtlCsv3Row, write_otl_csv_3col


def test_write_otl_csv_3col_roundtrip_lines(tmp_path: Path) -> None:
    p = tmp_path / "t.csv"
    rows = [
        OtlCsv3Row(1_700_000_000.0, 100.0, 1000.0),
        OtlCsv3Row(1_700_008_640.0, 101.5, 1100.0),
    ]
    n = write_otl_csv_3col(p, rows)
    assert n == 2
    text = p.read_text(encoding="utf-8")
    lines = [ln for ln in text.strip().splitlines() if ln.strip()]
    assert len(lines) == 2
    parts = lines[0].split(",")
    assert len(parts) == 3
    assert float(parts[0]) == 1_700_000_000.0
    assert float(parts[1]) == 100.0
    assert float(parts[2]) == 1000.0
