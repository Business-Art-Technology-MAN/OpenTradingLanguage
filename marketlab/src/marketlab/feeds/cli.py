# SPDX-License-Identifier: BSD-3-Clause
"""CLI: ``python -m marketlab.feeds …``"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path


def _cmd_yfinance(args: argparse.Namespace) -> int:
    from marketlab.feeds.yfinance import fetch_yfinance_to_csv

    out = args.out
    if out is None:
        out = Path(f"{args.symbol.replace('-', '_')}_otl.csv")
    n = fetch_yfinance_to_csv(
        args.symbol,
        out,
        interval=args.interval,
        start=args.start,
        end=args.end,
        auto_adjust=args.auto_adjust,
    )
    if n == 0:
        print("No rows returned.", file=sys.stderr)
        return 1
    print(f"Wrote {n} rows to {out}")
    return 0


def _cmd_normalize(args: argparse.Namespace) -> int:
    from marketlab.feeds.csv_adapter import normalize_ohlcv_csv_to_otl

    n = normalize_ohlcv_csv_to_otl(
        args.input,
        args.out,
        date_column=args.date_column,
        price_column=args.price_column,
        volume_column=args.volume_column,
    )
    if n == 0:
        print("No rows written (empty or all invalid).", file=sys.stderr)
        return 1
    print(f"Wrote {n} rows to {args.out}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="marketlab.feeds",
        description="Market data → OTL backtest CSV (3-column unix_ts, price, volume).",
    )
    sub = p.add_subparsers(dest="command", required=True)

    y = sub.add_parser("yfinance", help="Download history via yfinance")
    y.add_argument("symbol", help="Ticker, e.g. AAPL or BTC-USD")
    y.add_argument("-o", "--out", type=Path, help="Output CSV path")
    y.add_argument("--interval", default="1d", help="e.g. 1d, 1h")
    y.add_argument("--start", default=None, help="YYYY-MM-DD")
    y.add_argument("--end", default=None, help="YYYY-MM-DD (optional)")
    y.add_argument(
        "--auto-adjust",
        action="store_true",
        help="Use adjusted close (yfinance)",
    )
    y.set_defaults(func=_cmd_yfinance)

    n = sub.add_parser(
        "normalize",
        help="Convert OHLCV-style CSV to OTL 3-column (needs pandas)",
    )
    n.add_argument("input", type=Path, help="Input CSV path")
    n.add_argument("-o", "--out", type=Path, required=True, help="Output OTL CSV")
    n.add_argument("--date-column", default="Date")
    n.add_argument("--price-column", default="Close")
    n.add_argument("--volume-column", default="Volume")
    n.set_defaults(func=_cmd_normalize)

    return p


def main(argv: list[str] | None = None) -> int:
    argv = argv if argv is not None else sys.argv[1:]
    p = build_parser()
    args = p.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())
