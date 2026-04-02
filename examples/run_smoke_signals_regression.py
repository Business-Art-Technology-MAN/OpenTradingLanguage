#!/usr/bin/env python3
# SPDX-License-Identifier: BSD-3-Clause
"""Compile otl_smoke_vector.osl, run OTL_Core with smoke manifest, assert out_* columns."""

from __future__ import annotations

import argparse
import csv
import math
import subprocess
import sys
from pathlib import Path


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument(
        "--src-root",
        type=Path,
        required=True,
        help="OpenTradingLanguage repository root (contains examples/, src/shaders/).",
    )
    ap.add_argument("--oslc", type=Path, required=True, help="Path to oslc executable.")
    ap.add_argument(
        "--otl-core",
        type=Path,
        required=True,
        help="Path to OTL_Core executable.",
    )
    ap.add_argument(
        "--out-csv",
        type=Path,
        required=True,
        help="Where to write the signals CSV (temporary path is fine).",
    )
    args = ap.parse_args()

    root = args.src_root.resolve()
    shader = root / "examples/otl_smoke_vector.osl"
    oso = root / "examples/otl_smoke_vector.oso"
    manifest = root / "examples/otl_manifest/smoke_signals_manifest.json"
    stdosl = root / "src/shaders"

    for p in (shader, manifest, stdosl):
        if not p.exists():
            print(f"otl_smoke_signals: missing expected path: {p}", file=sys.stderr)
            return 1

    subprocess.run(
        [
            str(args.oslc),
            "-v",
            f"-I{stdosl}",
            str(shader),
            "-o",
            str(oso),
        ],
        check=True,
        cwd=str(root),
    )

    args.out_csv.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            str(args.otl_core),
            "--manifest",
            str(manifest),
            "--output-signals",
            str(args.out_csv),
        ],
        check=True,
        cwd=str(root),
    )

    if not args.out_csv.is_file():
        print(f"otl_smoke_signals: no CSV written at {args.out_csv}", file=sys.stderr)
        return 1

    with args.out_csv.open(newline="", encoding="utf-8") as f:
        rows = list(csv.reader(f))
    if len(rows) < 2:
        print("otl_smoke_signals: CSV has no data rows", file=sys.stderr)
        return 1

    header = rows[0]
    try:
        i_out0 = header.index("out_0")
        i_out1 = header.index("out_1")
        i_out2 = header.index("out_2")
        i_price = header.index("feed_price")
    except ValueError as e:
        print(f"otl_smoke_signals: missing column in header: {e}", file=sys.stderr)
        return 1

    tol = 1e-4
    for lineno, row in enumerate(rows[1:], start=2):
        if not row or all(not c.strip() for c in row):
            continue
        try:
            out0 = float(row[i_out0])
            out1 = float(row[i_out1])
            out2 = float(row[i_out2])
            feed_price = float(row[i_price])
        except (ValueError, IndexError) as e:
            print(f"otl_smoke_signals: bad row {lineno}: {e}", file=sys.stderr)
            return 1
        if not math.isclose(out0, 1.0, abs_tol=tol):
            print(
                f"otl_smoke_signals: row {lineno} out_0={out0} expected ~1.0",
                file=sys.stderr,
            )
            return 1
        if not math.isclose(out1, feed_price, rel_tol=0.0, abs_tol=tol):
            print(
                f"otl_smoke_signals: row {lineno} out_1={out1} feed_price={feed_price}",
                file=sys.stderr,
            )
            return 1
        if not math.isclose(out2, 0.0, abs_tol=tol):
            print(
                f"otl_smoke_signals: row {lineno} out_2={out2} expected ~0",
                file=sys.stderr,
            )
            return 1

    print("otl_smoke_signals: OK (out_* match feed_price / 1.0 / 0.0)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
