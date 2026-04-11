#!/usr/bin/env bash
# SPDX-License-Identifier: BSD-3-Clause
# Download OTL 3-column CSVs (unix_ts, price, volume) for the four demo tickers.
# Requires: pip install -e "marketlab/[feeds]" from the repo’s marketlab/ directory.
#
# Usage (from repo root):
#   ./examples/risk_parity_demo/fetch_yahoo_feeds.sh
#
# Symbols (Yahoo):
#   SPY  — US equities
#   TLT  — long Treasuries
#   GSG  — commodity index ETF (common stand-in for GSCI futures index)
#   UUP  — USD index ETF (common stand-in for DXY cash index)

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DATA_DIR="${SCRIPT_DIR}/data"
mkdir -p "${DATA_DIR}"

if ! command -v marketlab-feeds >/dev/null 2>&1; then
  echo "marketlab-feeds not on PATH. Install feeds extras from the repo:"
  echo "  cd marketlab && pip install -e \".[feeds]\""
  exit 1
fi

START="${START:-2018-01-01}"

fetch_one() {
  local sym="$1"
  local out="$2"
  echo "Fetching ${sym} -> ${out}"
  marketlab-feeds yfinance "${sym}" -o "${out}" --start "${START}"
}

fetch_one SPY "${DATA_DIR}/spy_otl.csv"
fetch_one TLT "${DATA_DIR}/tlt_otl.csv"
fetch_one GSG "${DATA_DIR}/gsg_otl.csv"
fetch_one UUP "${DATA_DIR}/uup_otl.csv"

echo "OK — OTL CSVs in ${DATA_DIR}/ (use paths in rp_yahoo_four_manifest.json)."
