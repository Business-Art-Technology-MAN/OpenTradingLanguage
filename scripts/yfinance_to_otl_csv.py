#!/usr/bin/env python3
# SPDX-License-Identifier: BSD-3-Clause
"""Legacy wrapper — prefer: ``python -m marketlab.feeds yfinance …`` or ``marketlab-feeds``.

Install: ``pip install -e marketlab[feeds]`` from the ``marketlab/`` directory (or repo root if wired).
"""

from __future__ import annotations

import sys
from pathlib import Path

_REPO_ROOT = Path(__file__).resolve().parent.parent
_ML_SRC = _REPO_ROOT / "marketlab" / "src"
if _ML_SRC.is_dir():
    sys.path.insert(0, str(_ML_SRC))


def main() -> int:
    try:
        from marketlab.feeds.cli import main as feeds_main
    except ImportError as e:
        print(
            "Install MarketLab with feed extras from the repo:\n"
            "  cd marketlab && pip install -e \".[feeds]\"\n"
            f"Import error: {e}",
            file=sys.stderr,
        )
        return 1
    # Delegate: argv[0] is this script; pass through subcommand args.
    return feeds_main(sys.argv[1:])


if __name__ == "__main__":
    raise SystemExit(main())
