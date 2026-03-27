#!/usr/bin/env python3
# SPDX-License-Identifier: BSD-3-Clause
"""Optional Yahoo-style history → OTL 3-column CSV (unix_ts, price, volume).

Requires: pip install yfinance pandas
Usage:
  python scripts/yfinance_to_otl_csv.py AAPL --out /tmp/aapl_otl.csv
  python scripts/yfinance_to_otl_csv.py BTC-USD --interval 1d --start 2020-01-01
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path


def main() -> int:
    p = argparse.ArgumentParser(description="yfinance → OTL Market Lab 3-column CSV")
    p.add_argument("symbol", help="Ticker symbol, e.g. AAPL or BTC-USD")
    p.add_argument("--out", "-o", type=Path, help="Output CSV path")
    p.add_argument("--interval", default="1d", help="yfinance interval, e.g. 1d, 1h")
    p.add_argument("--start", default=None, help="Start date YYYY-MM-DD")
    p.add_argument("--auto-adjust", action="store_true", help="Use adjusted close")
    args = p.parse_args()

    try:
        import yfinance as yf  # type: ignore
        import pandas as pd  # type: ignore
    except ImportError as e:
        print("Install dependencies: pip install yfinance pandas", file=sys.stderr)
        print(e, file=sys.stderr)
        return 1

    t = yf.Ticker(args.symbol)
    hist = t.history(
        interval=args.interval,
        start=args.start,
        auto_adjust=args.auto_adjust,
        actions=False,
    )
    if hist.empty:
        print("No rows returned.", file=sys.stderr)
        return 1

    # UTC epoch seconds (float), close, volume — matches OTL 3-column ingest
    idx_utc = pd.to_datetime(hist.index, utc=True)
    unix = (idx_utc.astype("int64") // 10**9).astype(float)
    close = hist["Close"].astype(float)
    vol = hist["Volume"].astype(float).fillna(0.0)

    out = args.out
    if out is None:
        out = Path(f"{args.symbol.replace('-', '_')}_otl.csv")

    lines = []
    for u, c, v in zip(unix, close, vol):
        lines.append(f"{u},{c},{v}\n")
    out.write_text("".join(lines), encoding="utf-8")
    print(f"Wrote {len(lines)} rows to {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
