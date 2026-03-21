#!/usr/bin/env python3
# SPDX-License-Identifier: BSD-3-Clause
"""
Normalize CME-style Corn daily ASCII (e.g. C00H.TXT) for OTL `teststrategy --backtest`.

Input columns (header row, quoted fields):
  "Date","Open","High","Low","Close","Volume","OpenInt"

Output CSV columns (no quotes required):
  index,dt,price,volume,open_interest,spread,ma10

  - price: Close in minimum-tick units (default tick size 0.25 dollars).
  - dt: calendar days since the previous row (0 on the first row).
  - spread: optional bid/ask proxy; here we use (High-Low)/tick_size (range in ticks).
  - ma10: rolling arithmetic mean of `price` over the last 10 rows (expanding until 10).

Example (normalize, compile strategy, run backtest):
  python3 normalize_c00h.py C00H.TXT -o corn_backtest.csv
  oslc -I/path/to/OpenTradingLanguage/src/shaders \\
      /path/to/OpenTradingLanguage/examples/otl_corn/corn_reversion.osl \\
      -o /path/to/OpenTradingLanguage/examples/otl_corn/corn_reversion.oso
  /path/to/build/bin/teststrategy --backtest --backtest-csv corn_backtest.csv \\
      --backtest-output corn.sig -o corn.sig null \\
      --shader corn_reversion corn
"""

from __future__ import annotations

import argparse
import csv
from collections import deque
from datetime import datetime
from pathlib import Path


def parse_date(s: str) -> datetime:
    s = s.strip().strip('"')
    for fmt in ("%Y-%m-%d", "%m/%d/%Y", "%m/%d/%y", "%Y%m%d"):
        try:
            return datetime.strptime(s, fmt)
        except ValueError:
            continue
    raise ValueError(f"Unrecognized date format: {s!r}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("input", type=Path, help="Path to C00H.TXT (or compatible CSV)")
    ap.add_argument(
        "-o",
        "--output",
        type=Path,
        required=True,
        help="Output CSV path for teststrategy --backtest-csv",
    )
    ap.add_argument(
        "--tick-size",
        type=float,
        default=0.25,
        help="Dollar size of one minimum tick (default: 0.25 for Corn)",
    )
    args = ap.parse_args()

    def col(row: dict[str, str], *candidates: str) -> str:
        for name in candidates:
            if name in row and row[name] is not None and str(row[name]).strip() != "":
                return str(row[name]).strip().strip('"')
        raise KeyError(f"Missing one of columns {candidates} in row {row!r}")

    rows: list[dict[str, str]] = []
    with args.input.open(newline="", encoding="utf-8", errors="replace") as f:
        reader = csv.DictReader(f)
        for row in reader:
            rows.append(row)

    if not rows:
        raise SystemExit("No data rows in input file.")

    out_lines: list[tuple[int, int, float, float, float, float, float]] = []
    prev_date: datetime | None = None
    price_window: deque[float] = deque(maxlen=10)

    for i, row in enumerate(rows):
        date_s = col(row, "Date", '"Date"')
        close = float(col(row, "Close", '"Close"'))
        high = float(col(row, "High", '"High"'))
        low = float(col(row, "Low", '"Low"'))
        vol = float(col(row, "Volume", '"Volume"'))
        oi = float(col(row, "OpenInt", '"OpenInt"', "Open Interest"))

        cur_date = parse_date(date_s)
        if prev_date is None:
            dt_days = 0
        else:
            dt_days = (cur_date - prev_date).days
        prev_date = cur_date

        price_tick = round(close / args.tick_size)
        range_ticks = max(0.0, (high - low) / args.tick_size)
        price_window.append(price_tick)
        ma10 = sum(price_window) / len(price_window)

        out_lines.append(
            (i, dt_days, float(price_tick), vol, oi, range_ticks, ma10)
        )

    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(
            [
                "index",
                "dt",
                "price",
                "volume",
                "open_interest",
                "spread",
                "ma10",
            ]
        )
        for tup in out_lines:
            w.writerow(tup)

    print(f"Wrote {len(out_lines)} rows to {args.output}")


if __name__ == "__main__":
    main()
