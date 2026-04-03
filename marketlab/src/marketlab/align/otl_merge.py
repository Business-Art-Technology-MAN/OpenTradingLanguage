# SPDX-License-Identifier: BSD-3-Clause
"""Merge two OTL 3-column CSVs (unix_ts, price, volume) on matching timestamps."""

from __future__ import annotations

from pathlib import Path

from marketlab.feeds.otl_csv import OtlCsv3Row, write_otl_csv_3col


def _parse_otl_csv_3col(path: Path, *, encoding: str = "utf-8") -> list[OtlCsv3Row]:
    """Parse no-header OTL CSV; skip empty lines and ``#`` comments."""

    text = path.read_text(encoding=encoding)
    rows: list[OtlCsv3Row] = []
    for line in text.splitlines():
        s = line.strip()
        if not s or s.startswith("#"):
            continue
        parts = s.split(",")
        if len(parts) < 3:
            continue
        try:
            ts = float(parts[0].strip())
            price = float(parts[1].strip())
            vol = float(parts[2].strip())
        except ValueError:
            continue
        rows.append(OtlCsv3Row(ts, price, vol))
    return rows


def merge_inner_primary_otl_csv(
    left_path: Path | str,
    right_path: Path | str,
    out_path: Path | str,
    *,
    encoding: str = "utf-8",
) -> int:
    """
    **Inner join** on ``unix_ts`` (first column).

    For each timestamp present in **both** files, emit **one** row using **price** and
    **volume** from the **left** file (primary). Timestamps must match exactly after float
    parse (same string of digits in the file).

    Returns number of rows written.
    """

    left = _parse_otl_csv_3col(Path(left_path), encoding=encoding)
    right = _parse_otl_csv_3col(Path(right_path), encoding=encoding)
    by_ts: dict[float, OtlCsv3Row] = {}
    for r in right:
        by_ts[r.unix_ts] = r

    merged: list[OtlCsv3Row] = []
    for r in left:
        if r.unix_ts in by_ts:
            merged.append(OtlCsv3Row(r.unix_ts, r.price, r.volume))

    if not merged:
        return 0
    return write_otl_csv_3col(out_path, merged, encoding=encoding)
