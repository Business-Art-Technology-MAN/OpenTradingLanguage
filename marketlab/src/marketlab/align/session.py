# SPDX-License-Identifier: BSD-3-Clause
"""Trading session / calendar filters for OTL 3-column CSV (Phase 3 hooks)."""

from __future__ import annotations

from datetime import datetime, time
from pathlib import Path
from zoneinfo import ZoneInfo

from marketlab.align.otl_merge import parse_otl_csv_3col
from marketlab.feeds.otl_csv import write_otl_csv_3col


def _parse_hhmm(s: str) -> time:
    s = s.strip()
    parts = s.split(":")
    if len(parts) != 2:
        raise ValueError(f"expected HH:MM, got {s!r}")
    h, m = int(parts[0]), int(parts[1])
    if not (0 <= h <= 23 and 0 <= m <= 59):
        raise ValueError(f"invalid clock time: {s!r}")
    return time(h, m)


def filter_otl_csv_by_session(
    in_path: Path | str,
    out_path: Path | str,
    *,
    timezone: str,
    session_start: str,
    session_end: str,
    weekdays_only: bool = True,
    encoding: str = "utf-8",
) -> int:
    """
    Keep rows whose **wall-clock** time in ``timezone`` falls in
    ``[session_start, session_end]`` (same calendar day, ``HH:MM`` strings).

    ``unix_ts`` is interpreted as **seconds since epoch** (UTC semantics); it is
    converted with :class:`zoneinfo.ZoneInfo` for local session comparison.

    If ``weekdays_only`` is true, **Saturday** and **Sunday** (in that timezone)
    are dropped.

    Returns the number of rows written.
    """

    tz = ZoneInfo(timezone)
    t0 = _parse_hhmm(session_start)
    t1 = _parse_hhmm(session_end)
    if t0 > t1:
        raise ValueError(
            f"session_start {session_start!r} must be <= session_end {session_end!r} "
            "(overnight sessions are not supported in this hook)"
        )

    rows_in = parse_otl_csv_3col(Path(in_path), encoding=encoding)
    kept = []
    for r in rows_in:
        dt = datetime.fromtimestamp(r.unix_ts, tz=tz)
        if weekdays_only and dt.weekday() >= 5:
            continue
        lt = dt.time()
        if t0 <= lt <= t1:
            kept.append(r)

    return write_otl_csv_3col(out_path, kept, encoding=encoding)
