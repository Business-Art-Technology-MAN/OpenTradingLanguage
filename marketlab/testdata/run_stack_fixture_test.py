#!/usr/bin/env python3
# SPDX-License-Identifier: BSD-3-Clause
"""Compile otl_stack_a/b.osl, run OTL_Core on minimal_stack_manifest.json (Phase 3.5 stack)."""

from __future__ import annotations

import argparse
import csv
import subprocess
import sys
from pathlib import Path


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument(
        "--src-root",
        type=Path,
        required=True,
        help="OpenTradingLanguage repository root.",
    )
    ap.add_argument("--oslc", type=Path, required=True, help="Path to oslc executable.")
    ap.add_argument("--otl-core", type=Path, required=True, help="Path to OTL_Core.")
    ap.add_argument(
        "--out-csv",
        type=Path,
        required=True,
        help="Where to write the signals CSV.",
    )
    args = ap.parse_args()

    root = args.src_root.resolve()
    td = root / "marketlab/testdata"
    manifest = td / "minimal_stack_manifest.json"
    stdosl = root / "src/shaders"
    for p in (manifest, stdosl, td / "minimal_feed.csv"):
        if not p.exists():
            print(f"otl_stack_fixture: missing: {p}", file=sys.stderr)
            return 1

    for stem in ("otl_stack_a", "otl_stack_b"):
        osl = td / f"{stem}.osl"
        oso = td / f"{stem}.oso"
        if not osl.exists():
            print(f"otl_stack_fixture: missing: {osl}", file=sys.stderr)
            return 1
        subprocess.run(
            [str(args.oslc), "-v", f"-I{stdosl}", str(osl), "-o", str(oso)],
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
        print(f"otl_stack_fixture: no CSV at {args.out_csv}", file=sys.stderr)
        return 1

    with args.out_csv.open(newline="", encoding="utf-8") as f:
        rows = list(csv.reader(f))
    if len(rows) < 2:
        print("otl_stack_fixture: expected header + data rows", file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
