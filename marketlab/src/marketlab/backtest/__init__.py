# SPDX-License-Identifier: BSD-3-Clause
"""Backtest runners (OTL_Core subprocess and future in-process hooks)."""

from .runner import BacktestResult, run_otl_core

__all__ = ["BacktestResult", "run_otl_core"]
