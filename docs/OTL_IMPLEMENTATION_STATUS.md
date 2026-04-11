# OTL layered I/O — implementation status

This tracks [OTL_LAYERED_IO_ARCHITECTURE_PROMPT.md](./OTL_LAYERED_IO_ARCHITECTURE_PROMPT.md). **I/O requirements and design discussion:** [OTL_IO_REQUIREMENTS.md](./OTL_IO_REQUIREMENTS.md).

| Item | Status |
|------|--------|
| `TickSample` / `ShaderTickOutput` / CSV header documented | **Done** — [OTL_IO_CONTRACTS.md](./OTL_IO_CONTRACTS.md) |
| `MarketRunContext` + `IRunRecorder` + `init(..., MarketRunContext)` | **Done** — `src/include/OTL/otl_market_context.h`, `otl_run.hpp` |
| `AlignmentEngine` MVP (`alignment_inner_join_index`) | **Done** — `src/include/OTL/otl_alignment.h`, `otl_alignment.cpp` |
| Non-CSV native C++ feed (Parquet/SQLite) | **Not done** — use Python → temp CSV / Parquet + manifest path, or inject `IMarketSeriesSource` |
| `ParquetTickShaderSink` / JSONL sink | **Not done** — CSV sink is default |
| Python `yfinance` normalizer | **Helper script** — `scripts/yfinance_to_otl_csv.py` (optional `yfinance`) |
| Manifest `data_bindings` / `io_schema_version` in C++ loader | **Not done** — optional future |
| `IMultiInstrumentSeriesSource` | **Not done** — future |
| **Multi-layer `ShaderGroup` + layer connections** (`ConnectShaders`-style) in OTL_Core | **MVP done** — `src/otl_core/otl_run.cpp`: multiple `Shader()` layers per feed segment, `ConnectShaders(src,"out",dst,"cin")` between consecutive layers; signals sink uses **last** layer. Fixture: [marketlab/testdata/minimal_stack_manifest.json](../marketlab/testdata/minimal_stack_manifest.json) + `otl_stack_*.osl` (compile with `oslc` from `testdata/` per [run_fixture_test.sh](../marketlab/testdata/run_fixture_test.sh)). **Reference:** OSL [*The Big Picture*](https://open-shading-language.readthedocs.io/en/main/bigpicture.html#shader-groups-layers-and-connections). |
| OTL **market closures** (`market_signal`, `market_portfolio`) + host `register_extra_closures` / `otl_set_extra_closure_registrar` | **Done** — [OTL_MARKET_CLOSURES.md](./OTL_MARKET_CLOSURES.md), `src/otl_core/otl_market_closures.cpp`, `src/shaders/otl_market_closures.oslh`, `examples/otl_market_closure_demo.osl` |

---

## Files added (summary)

| Path | Role |
|------|------|
| `docs/OTL_IO_CONTRACTS.md` | Contract reference |
| `docs/OTL_IMPLEMENTATION_STATUS.md` | This file |
| `src/include/OTL/otl_market_context.h` | `MarketRunContext`, `IRunRecorder` |
| `src/include/OTL/otl_alignment.h` | Alignment MVP |
| `src/otl_core/otl_alignment.cpp` | Implementation |
| `scripts/yfinance_to_otl_csv.py` | Retail OHLCV → OTL CSV |
| `src/include/OTL/otl_market_closures.h` | Register market closures + optional host hook |
| `src/shaders/otl_market_closures.oslh` | OSL `BUILTIN` declarations for strategy shaders |

---

## Market Lab

Live UI and graph engine are developed in **`marketlab/`** in this repository. See [`marketlab/docs/OTL_INTEGRATION.md`](../marketlab/docs/OTL_INTEGRATION.md) for subprocess integration, `OTL_CORE_EXE`, `--output-signals`, and signals CSV. Product workflow: [`marketlab/docs/LOOKDEV_WORKFLOW.md`](../marketlab/docs/LOOKDEV_WORKFLOW.md). **Desktop UI** (Gaffer-like layout/style, Tauri): [`marketlab/docs/UI_GAFFER_PARITY.md`](../marketlab/docs/UI_GAFFER_PARITY.md). **Security & locality:** [`marketlab/docs/SECURITY_AND_LOCALITY.md`](../marketlab/docs/SECURITY_AND_LOCALITY.md).
