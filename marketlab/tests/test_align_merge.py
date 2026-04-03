# SPDX-License-Identifier: BSD-3-Clause

from pathlib import Path

from marketlab.align.otl_merge import merge_inner_primary_otl_csv


def test_merge_inner_primary_overlapping_ts(tmp_path: Path) -> None:
    left = tmp_path / "a.csv"
    right = tmp_path / "b.csv"
    out = tmp_path / "m.csv"
    left.write_text("100.0,1.0,10.0\n200.0,2.0,20.0\n", encoding="utf-8")
    right.write_text("100.0,99.0,99.0\n200.0,99.0,99.0\n", encoding="utf-8")
    n = merge_inner_primary_otl_csv(left, right, out)
    assert n == 2
    lines = [ln for ln in out.read_text(encoding="utf-8").splitlines() if ln.strip()]
    assert lines[0] == "100.0,1.0,10.0"
    assert lines[1] == "200.0,2.0,20.0"


def test_merge_inner_primary_no_overlap_returns_zero(tmp_path: Path) -> None:
    left = tmp_path / "a.csv"
    right = tmp_path / "b.csv"
    out = tmp_path / "m.csv"
    left.write_text("1.0,1.0,1.0\n", encoding="utf-8")
    right.write_text("2.0,2.0,2.0\n", encoding="utf-8")
    n = merge_inner_primary_otl_csv(left, right, out)
    assert n == 0


def test_merge_skips_comments(tmp_path: Path) -> None:
    left = tmp_path / "a.csv"
    right = tmp_path / "b.csv"
    out = tmp_path / "m.csv"
    left.write_text("# hdr\n10.0,3.0,30.0\n", encoding="utf-8")
    right.write_text("10.0,0.0,0.0\n", encoding="utf-8")
    n = merge_inner_primary_otl_csv(left, right, out)
    assert n == 1
    assert out.read_text(encoding="utf-8").strip() == "10.0,3.0,30.0"
