#!/usr/bin/env bash
# Compile OTL example strategies with the correct -I for stdosl.h (src/shaders).
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
OSLC="${OSLC:-$ROOT/build/bin/oslc}"
# oslc expects one argv like -Isrc/shaders; "-I /path" is parsed as two args and
# silently drops the include path, so stdosl.h is not found.
INC="-I${ROOT}/src/shaders"
"$OSLC" "$INC" "$SCRIPT_DIR/corn_reversion.osl" -o "$SCRIPT_DIR/corn_reversion.oso"
"$OSLC" "$INC" "$SCRIPT_DIR/market_sensor.osl" -o "$SCRIPT_DIR/market_sensor.oso"
