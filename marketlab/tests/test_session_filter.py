# SPDX-License-Identifier: BSD-3-Clause

from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from marketlab.align.session import filter_otl_csv_by_session


def _ts_et(*, y: int, m: int, d: int, hh: int, mm: int) -> float:
    dt = datetime(y, m, d, hh, mm, tzinfo=ZoneInfo("America/New_York"))
    return dt.timestamp()


def test_session_filter_weekday_in_rth(tmp_path: Path) -> None:
    inp = tmp_path / "in.csv"
    out = tmp_path / "out.csv"
    t = _ts_et(y=2024, m=1, d=2, hh=14, mm=30)  # Tue 2:30 PM ET
    inp.write_text(f"{t},1.0,10.0\n", encoding="utf-8")
    n = filter_otl_csv_by_session(
        inp,
        out,
        timezone="America/New_York",
        session_start="09:30",
        session_end="16:00",
        weekdays_only=True,
    )
    assert n == 1
    assert out.read_text(encoding="utf-8").strip() == f"{t},1.0,10.0"


def test_session_filter_drops_weekend(tmp_path: Path) -> None:
    inp = tmp_path / "in.csv"
    out = tmp_path / "out.csv"
    t = _ts_et(y=2024, m=1, d=6, hh=14, mm=30)  # Sat 2:30 PM ET
    inp.write_text(f"{t},1.0,10.0\n", encoding="utf-8")
    n = filter_otl_csv_by_session(
        inp,
        out,
        timezone="America/New_York",
        session_start="09:30",
        session_end="16:00",
        weekdays_only=True,
    )
    assert n == 0


def test_session_filter_drops_before_open(tmp_path: Path) -> None:
    inp = tmp_path / "in.csv"
    out = tmp_path / "out.csv"
    t = _ts_et(y=2024, m=1, d=2, hh=8, mm=0)  # Tue pre-market ET
    inp.write_text(f"{t},1.0,10.0\n", encoding="utf-8")
    n = filter_otl_csv_by_session(
        inp,
        out,
        timezone="America/New_York",
        session_start="09:30",
        session_end="16:00",
        weekdays_only=True,
    )
    assert n == 0
