# SPDX-License-Identifier: BSD-3-Clause
"""Offline tests for yfinance → OTL CSV path (no network)."""

from __future__ import annotations

from marketlab.feeds.otl_csv import OtlCsv3Row
from marketlab.feeds.yfinance import fetch_yfinance_to_csv


def test_fetch_yfinance_to_csv_uses_rows_and_canonical_writer(
    tmp_path,
    monkeypatch,
) -> None:
    """fetch_yfinance_to_csv must write 3-column OTL CSV via write_otl_csv_3col."""

    monkeypatch.setattr(
        "marketlab.feeds.yfinance.fetch_yfinance_rows",
        lambda *a, **k: [
            OtlCsv3Row(1_700_000_000.0, 100.0, 1000.0),
            OtlCsv3Row(1_700_086_400.0, 101.5, 1100.0),
        ],
    )
    out = tmp_path / "yf_otl.csv"
    n = fetch_yfinance_to_csv("DUMMY", out)
    assert n == 2
    lines = [ln for ln in out.read_text(encoding="utf-8").splitlines() if ln.strip()]
    assert len(lines) == 2
    parts = lines[0].split(",")
    assert len(parts) == 3
    assert float(parts[0]) == 1_700_000_000.0
    assert float(parts[1]) == 100.0
    assert float(parts[2]) == 1000.0
