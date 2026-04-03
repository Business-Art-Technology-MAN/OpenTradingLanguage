# SPDX-License-Identifier: BSD-3-Clause
"""Market data adapters → OTL `InMemoryMarketSeriesSource` CSV shapes.

See :doc:`FEEDS` (``docs/FEEDS.md``) and parent ``docs/OTL_IO_CONTRACTS.md``.
"""

from marketlab.feeds.otl_csv import OtlCsv3Row, write_otl_csv_3col

__all__ = [
    "OtlCsv3Row",
    "write_otl_csv_3col",
    # Optional: yfinance / csv_adapter — import from submodules if you use [feeds]
]
