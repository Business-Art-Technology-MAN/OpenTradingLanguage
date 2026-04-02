# SPDX-License-Identifier: BSD-3-Clause
"""Invoke OTL_Core for a manifest-driven backtest."""

from __future__ import annotations

import os
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Sequence


@dataclass(frozen=True)
class BacktestResult:
    returncode: int
    stdout: str
    stderr: str
    manifest_path: Path
    output_signals_path: Path | None


def run_otl_core(
    manifest_path: Path | str,
    *,
    output_signals_path: Path | str | None = None,
    otl_core_exe: str | None = None,
    cwd: Path | str | None = None,
    extra_args: Sequence[str] | None = None,
) -> BacktestResult:
    """
    Run OTL_Core --manifest <json> [--output-signals <csv>].

    otl_core_exe defaults to os.environ[\"OTL_CORE_EXE\"] and must be set.
    """
    exe = otl_core_exe or os.environ.get("OTL_CORE_EXE")
    if not exe:
        raise OSError(
            "OTL_CORE_EXE is not set; point it at the OTL_Core binary "
            "(see marketlab/docs/OTL_INTEGRATION.md)."
        )

    mp = Path(manifest_path).resolve()
    cmd: list[str] = [exe, "--manifest", str(mp)]
    out_path: Path | None = None
    if output_signals_path is not None:
        out_path = Path(output_signals_path).resolve()
        cmd.extend(["--output-signals", str(out_path)])
    if extra_args:
        cmd.extend(extra_args)

    proc = subprocess.run(
        cmd,
        cwd=str(cwd) if cwd else None,
        capture_output=True,
        text=True,
        check=False,
    )
    return BacktestResult(
        returncode=proc.returncode,
        stdout=proc.stdout or "",
        stderr=proc.stderr or "",
        manifest_path=mp,
        output_signals_path=out_path,
    )
