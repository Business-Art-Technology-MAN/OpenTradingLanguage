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
| **Multi-layer `ShaderGroup` + layer connections** (`ConnectShaders`-style) in OTL_Core | **Not done** — **Phase 3.5** in [marketlab/docs/ROADMAP_LOOKDEV_PIPELINE.md](../marketlab/docs/ROADMAP_LOOKDEV_PIPELINE.md); **reference:** OSL [*The Big Picture* — shader groups, layers, connections](https://open-shading-language.readthedocs.io/en/main/bigpicture.html#shader-groups-layers-and-connections), [Chapter 9 — Describing shader groups](https://open-shading-language.readthedocs.io/en/main/shadergroups.html). |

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

---

## Market Lab

Live UI and graph engine are developed in **`marketlab/`** in this repository. See [`marketlab/docs/OTL_INTEGRATION.md`](../marketlab/docs/OTL_INTEGRATION.md) for subprocess integration, `OTL_CORE_EXE`, `--output-signals`, and signals CSV. Product workflow: [`marketlab/docs/LOOKDEV_WORKFLOW.md`](../marketlab/docs/LOOKDEV_WORKFLOW.md). **Desktop UI** (Gaffer-like layout/style, Tauri): [`marketlab/docs/UI_GAFFER_PARITY.md`](../marketlab/docs/UI_GAFFER_PARITY.md). **Security & locality:** [`marketlab/docs/SECURITY_AND_LOCALITY.md`](../marketlab/docs/SECURITY_AND_LOCALITY.md).
