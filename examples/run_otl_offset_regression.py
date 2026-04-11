#!/usr/bin/env python3
# SPDX-License-Identifier: BSD-3-Clause
"""Compile otl_offset_smoke.osl, run OTL_Core, assert otl:offset exposes previous tick close."""

from __future__ import annotations

import argparse
import csv
import io
import subprocess
import sys
from pathlib import Path


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--src-root", type=Path, required=True)
    ap.add_argument("--oslc", type=Path, required=True)
    ap.add_argument("--otl-core", type=Path, required=True)
    ap.add_argument("--out-csv", type=Path, required=True)
    args = ap.parse_args()

    root = args.src_root.resolve()
    shader = root / "examples/otl_offset_smoke.osl"
    oso = root / "examples/otl_offset_smoke.oso"
    manifest = root / "examples/otl_manifest/otl_offset_smoke_manifest.json"
    stdosl = root / "src/shaders"
    for p in (shader, manifest, stdosl):
        if not p.exists():
            print(f"otl_offset: missing {p}", file=sys.stderr)
            return 1

    subprocess.run(
        [str(args.oslc), "-v", f"-I{stdosl}", str(shader), "-o", str(oso)],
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

    text = args.out_csv.read_text(encoding="utf-8").lstrip("\ufeff")
    rows = list(csv.DictReader(io.StringIO(text)))
    if len(rows) < 2:
        print("otl_offset: need at least 2 CSV rows", file=sys.stderr)
        return 1

    # sample_backtest row0 close=1000, row1 close=995
    r0 = rows[0]
    r1 = rows[1]
    p0 = float(r0["feed_price"])
    p1 = float(r1["feed_price"])
    o0 = float(r1["out_0"])
    o1 = float(r1["out_1"])
    o2 = float(r1["out_2"])
    if abs(o0 - p1) > 0.02:
        print(f"otl_offset: out_0={o0} expected ~ feed_price row1 {p1}", file=sys.stderr)
        return 1
    if abs(o1 - p0) > 0.02:
        print(f"otl_offset: out_1={o1} expected previous close {p0}", file=sys.stderr)
        return 1
    if abs(o2 - 1.0) > 1e-3:
        print(f"otl_offset: out_2={o2} expected 1 (offset ok)", file=sys.stderr)
        return 1

    z = rows[0]
    if abs(float(z["out_2"])) > 1e-3:
        print("otl_offset: tick 0 should have out_2=0 (no history)", file=sys.stderr)
        return 1

    print("otl_offset: OK (previous tick close visible via otl:offset)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
