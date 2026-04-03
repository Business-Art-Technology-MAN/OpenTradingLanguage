# SPDX-License-Identifier: BSD-3-Clause
"""Yahoo Finance → OTL 3-column CSV via `yfinance` (optional dependency)."""

from __future__ import annotations

from pathlib import Path

from marketlab.feeds.otl_csv import OtlCsv3Row, write_otl_csv_3col


def _require_deps() -> None:
    try:
        import yfinance  # noqa: F401
        import pandas  # noqa: F401
    except ImportError as e:
        raise ImportError(
            "yfinance adapter requires optional deps: pip install 'marketlab[feeds]'"
        ) from e


def fetch_yfinance_rows(
    symbol: str,
    *,
    interval: str = "1d",
    start: str | None = None,
    end: str | None = None,
    auto_adjust: bool = False,
) -> list[OtlCsv3Row]:
    """
    Download history and return rows suitable for :func:`write_otl_csv_3col`.

    - Uses **Close** for price and **Volume** (zeros if NaN).
    - Index is converted to **UTC** epoch seconds (float).
    """
    _require_deps()
    import pandas as pd
    import yfinance as yf

    t = yf.Ticker(symbol)
    hist = t.history(
        interval=interval,
        start=start,
        end=end,
        auto_adjust=auto_adjust,
        actions=False,
    )
    if hist.empty:
        return []

    idx_utc = pd.to_datetime(hist.index, utc=True)
    unix = (idx_utc.astype("int64") // 10**9).astype(float)
    close = hist["Close"].astype(float)
    vol = hist["Volume"].astype(float).fillna(0.0)

    out: list[OtlCsv3Row] = []
    for u, c, v in zip(unix, close, vol):
        out.append(OtlCsv3Row(float(u), float(c), float(v)))
    return out


def fetch_yfinance_to_csv(
    symbol: str,
    out_path: Path | str,
    *,
    interval: str = "1d",
    start: str | None = None,
    end: str | None = None,
    auto_adjust: bool = False,
) -> int:
    """Fetch and write OTL 3-column CSV; returns row count."""
    rows = fetch_yfinance_rows(
        symbol,
        interval=interval,
        start=start,
        end=end,
        auto_adjust=auto_adjust,
    )
    if not rows:
        return 0
    return write_otl_csv_3col(out_path, rows)
