# Risk parity OSL stack (Market Lab / OTL_Core)

Four **surface** layers in one feed segment, connected **`out` → `cin`** (Phase 3.5 shader group):

| Layer | File | Role |
|-------|------|------|
| 0 | `otl_rp_01_feed.osl` | Build three scalar features from tick attributes (`otl_price_tick`, `otl_volume`, `otl_price_ma10`). |
| 1 | `otl_rp_02_vol.osl` | Per-component volatility proxy (absolute feature magnitude). |
| 2 | `otl_rp_03_invvol.osl` | Inverse-vol weights normalized to sum 1 (MVP risk parity). |
| 3 | `otl_rp_04_portfolio.osl` | Emit **weights** on `vector out` and a symbolic **`Ci`** tree (`signal` → `hrp_node` → `portfolio_intent`). |

This is a **pedagogical** pipeline on a **single** equity CSV: the three components are **synthetic buckets**, not separate underlyings. For **true** multi-asset RP, align several feeds and merge features (Python / manifest) before a shader that consumes a wider vector or multivector stream.

## Compile (from repo root)

Use an **absolute** path for `-I` (or `$PWD/src/shaders`) so the compiler’s injected `#include` for `stdosl.h` resolves; a bare `src/shaders` relative path can fail when the shader lives in a subdirectory.

```bash
STDOSL="$(pwd)/src/shaders"
for f in otl_rp_01_feed otl_rp_02_vol otl_rp_03_invvol otl_rp_04_portfolio; do
  build/bin/oslc -I"$STDOSL" "examples/risk_parity/${f}.osl" -o "examples/risk_parity/${f}.oso"
done
```

## Run OTL_Core

```bash
build/bin/OTL_Core --manifest examples/risk_parity/risk_parity_manifest.json \
  --output-signals /tmp/rp_signals.csv
```

Paths in the manifest are **relative to the manifest file’s directory** (`examples/risk_parity/`), so `../../marketlab/testdata/minimal_feed.csv` resolves to the minimal fixture feed.

## Market Lab

Point the UI or `marketlab run backtest --manifest …` at `risk_parity_manifest.json` with `OTL_CORE_EXE` set; the signals CSV includes **`closure_type`** = `risk_parity_portfolio` on the last layer when using current OTL I/O.

## Multi-feed Yahoo demo (SPY / TLT / GSG / UUP)

For **four feeder nodes → four shader segments → portfolio → analytics**, see **[../risk_parity_demo/README.md](../risk_parity_demo/README.md)** (`fetch_yahoo_feeds.sh`, `rp_yahoo_four_manifest.json`).
