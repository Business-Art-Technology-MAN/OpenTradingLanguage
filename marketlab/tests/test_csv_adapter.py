# SPDX-License-Identifier: BSD-3-Clause

import importlib.util

import pytest

from marketlab.feeds.csv_adapter import normalize_ohlcv_csv_to_otl


@pytest.mark.skipif(
    importlib.util.find_spec("pandas") is None,
    reason="pandas not installed (pip install marketlab[feeds])",
)
def test_normalize_ohlcv_csv_to_otl_basic(tmp_path) -> None:
    inp = tmp_path / "in.csv"
    out = tmp_path / "out.csv"
    inp.write_text(
        "Date,Close,Volume\n"
        "2024-01-02,100.0,1000\n"
        "2024-01-03,101.5,1100\n",
        encoding="utf-8",
    )
    n = normalize_ohlcv_csv_to_otl(inp, out, date_column="Date")
    assert n == 2
    lines = [ln for ln in out.read_text(encoding="utf-8").splitlines() if ln.strip()]
    assert len(lines) == 2
    assert len(lines[0].split(",")) == 3


@pytest.mark.skipif(
    importlib.util.find_spec("pandas") is None,
    reason="pandas not installed (pip install marketlab[feeds])",
)
def test_normalize_ohlcv_csv_to_otl_missing_date_column_raises(tmp_path) -> None:
    inp = tmp_path / "in.csv"
    out = tmp_path / "out.csv"
    inp.write_text("WrongCol,Close,Volume\n2024-01-02,100.0,1000\n", encoding="utf-8")
    try:
        normalize_ohlcv_csv_to_otl(inp, out, date_column="Date")
    except KeyError as e:
        assert "Date" in str(e) or "Date" in repr(e)
    else:
        raise AssertionError("expected KeyError for missing date column")
