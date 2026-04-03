# SPDX-License-Identifier: BSD-3-Clause
"""Write OTL-compatible backtest CSV rows consumed by ``load_from_backtest_csv`` (C++).

3-column rows: ``unix_ts, price_tick, volume`` — see ``otl::InMemoryMarketSeriesSource``
in ``src/otl_core/otl_market_series.cpp``.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, TextIO


@dataclass(frozen=True)
class OtlCsv3Row:
    """One tick in the 3-column Market Lab shape."""

    unix_ts: float
    price: float
    volume: float


def write_otl_csv_3col(
    path: Path | str,
    rows: Iterable[OtlCsv3Row],
    *,
    encoding: str = "utf-8",
) -> int:
    """
    Write **no header** — one row per line ``unix_ts,price,volume``.

    Returns number of data rows written.
    """
    p = Path(path)
    n = 0
    lines: list[str] = []
    for r in rows:
        lines.append(f"{r.unix_ts},{r.price},{r.volume}\n")
        n += 1
    p.write_text("".join(lines), encoding=encoding)
    return n


def write_otl_csv_3col_stream(
    fp: TextIO,
    rows: Iterable[OtlCsv3Row],
) -> int:
    """Write rows to an open text stream."""
    n = 0
    for r in rows:
        fp.write(f"{r.unix_ts},{r.price},{r.volume}\n")
        n += 1
    return n
