# SPDX-License-Identifier: BSD-3-Clause
"""Normalize arbitrary OHLCV-style CSV → OTL 3-column backtest CSV."""

from __future__ import annotations

from pathlib import Path

from marketlab.feeds.otl_csv import OtlCsv3Row, write_otl_csv_3col


def _require_pandas() -> None:
    try:
        import pandas  # noqa: F401
    except ImportError as e:
        raise ImportError(
            "CSV normalization requires pandas: pip install 'marketlab[feeds]'"
        ) from e


def normalize_ohlcv_csv_to_otl(
    input_path: Path | str,
    output_path: Path | str,
    *,
    date_column: str = "Date",
    price_column: str = "Close",
    volume_column: str = "Volume",
    date_format: str | None = None,
) -> int:
    """
    Read a CSV with at least date + price + volume columns; write OTL 3-column CSV.

    - Parses ``date_column`` with :func:`pandas.to_datetime` (UTC).
    - Drops rows with missing price.
    - ``volume`` NaN → 0.

    Common Yahoo export column names: ``Date``, ``Close``, ``Volume``.
    """
    _require_pandas()
    import pandas as pd

    inp = Path(input_path)
    df = pd.read_csv(inp)
    if date_column not in df.columns:
        raise KeyError(
            f"Column {date_column!r} not found; have: {list(df.columns)}"
        )
    if price_column not in df.columns:
        raise KeyError(
            f"Column {price_column!r} not found; have: {list(df.columns)}"
        )
    vol_col = volume_column if volume_column in df.columns else None

    ts = pd.to_datetime(df[date_column], utc=True, format=date_format)
    unix = (ts.astype("int64") // 10**9).astype(float)
    price = pd.to_numeric(df[price_column], errors="coerce")
    if vol_col is not None:
        vol = pd.to_numeric(df[volume_column], errors="coerce").fillna(0.0)
    else:
        vol = pd.Series(0.0, index=df.index)

    rows: list[OtlCsv3Row] = []
    for u, p, v in zip(unix, price, vol):
        if p != p:  # NaN
            continue
        rows.append(OtlCsv3Row(float(u), float(p), float(v)))

    if not rows:
        return 0
    return write_otl_csv_3col(output_path, rows)
