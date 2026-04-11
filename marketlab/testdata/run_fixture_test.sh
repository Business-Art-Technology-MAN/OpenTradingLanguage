#!/usr/bin/env bash
# Compile minimal_shader.osl → .oso and run OTL_Core on minimal_manifest.json.
# Usage: from repo root: ./marketlab/testdata/run_fixture_test.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# OpenTradingLanguage repo root (testdata → marketlab → root)
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

OSLC="${REPO_ROOT}/build/bin/oslc"
if [[ ! -x "$OSLC" ]]; then
  OSLC="$(command -v oslc || true)"
fi
if [[ -z "$OSLC" || ! -x "$OSLC" ]]; then
  echo "oslc not found. Build the project so build/bin/oslc exists, or put oslc on PATH."
  exit 1
fi

OTLC="${OTL_CORE_EXE:-}"
if [[ -z "$OTLC" ]]; then
  OTLC="${REPO_ROOT}/build/bin/OTL_Core"
fi
if [[ ! -x "$OTLC" ]]; then
  echo "OTL_Core not found at: $OTLC"
  echo "Set OTL_CORE_EXE to your OTL_Core binary or build OpenTradingLanguage with OTL_Core enabled."
  exit 1
fi

STDOSL_DIR="${REPO_ROOT}/src/shaders"
if [[ ! -f "${STDOSL_DIR}/stdosl.h" ]]; then
  echo "Expected stdosl.h at ${STDOSL_DIR}/stdosl.h — run this script from a full OpenTradingLanguage checkout."
  exit 1
fi

echo "Using oslc:    $OSLC"
echo "Using OTL_Core: $OTLC"

"$OSLC" -I"$STDOSL_DIR" "$SCRIPT_DIR/minimal_shader.osl" -o "$SCRIPT_DIR/minimal_shader.oso"
"$OSLC" -I"$STDOSL_DIR" "$SCRIPT_DIR/comprehensive_fixture.osl" -o "$SCRIPT_DIR/comprehensive_fixture.oso"

OUT_CSV="${SCRIPT_DIR}/tmp_signals.csv"
"$OTLC" --manifest "$SCRIPT_DIR/minimal_manifest.json" --output-signals "$OUT_CSV"

echo "OK — signals: $OUT_CSV"
head -5 "$OUT_CSV" || true
