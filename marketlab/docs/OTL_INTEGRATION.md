# OTL integration (MarketLab ↔ OpenTradingLanguage)

MarketLab drives the OTL stack built in the **parent repository**. This document is the contract for subprocess-based tools and future UI.

---

## Binaries and paths

| Artifact | Typical location (parent build) | Env override |
|----------|---------------------------------|--------------|
| `OTL_Core` | `build/bin/OTL_Core` or project-specific | **`OTL_CORE_EXE`** — absolute path to executable |

Optional:

| Variable | Meaning |
|----------|---------|
| `OSL_ROOT` / `PATH` | Must include **`oslc`** if the UI compiles `.osl` on save. |

---

## ExecutionManifest JSON

Must match **`otl::ManifestLoader`** in `src/otl_bridge/ManifestLoader.cpp`.

**Top-level keys (supported today):**

| Key | Type | Notes |
|-----|------|--------|
| `strategy_name` | string | |
| `version` | string | |
| `execution_order` | string[] | Node ids in run order |
| `nodes` | object[] | `id`, `family`, `node_type`, `scope`, optional `osl_file`, optional `params` map |
| `getattribute_bindings` | object[] | `shader_node_id`, `sink_socket`, `upstream_node_id`, `source_socket`, `kind`, `stream_id` |
| `data_sources` | object | Node id → **path string** (CSV or resolved file) |
| `probe_targets` | object[] | `probe_node_id`, `upstream_node_id`, `source_socket`, `sink_socket`, optional `log` |

Additional keys may exist in JSON; the C++ loader ignores unknown fields where not parsed.

**Python:** build manifests with `marketlab.manifest.ExecutionManifest.to_dict()` so the shape stays aligned.

---

## Running a backtest (CLI)

```bash
"$OTL_CORE_EXE" --manifest /path/to/manifest.json --output-signals /path/to/signals.csv
```

Exit code non-zero → surface stderr to the user (compile/runtime errors).

---

## Signals CSV

Format is fixed for `otl::CsvTickShaderSink`; see **[OTL_IO_CONTRACTS.md](../../docs/OTL_IO_CONTRACTS.md)** in the parent repo for header and column semantics.

Downstream **P&L or metrics** are not produced by `OTL_Core`; MarketLab or notebooks post-process the CSV.

---

## `TickSample` / feed layout

Shaders read market state via host streams; for OHLCV-style feeds the host may expose `vector3` as `(unix_ts, close, volume)` when `unix_ts` is non-zero — see `OTL_IO_CONTRACTS.md`.

---

## Related C++ types

- `otl::MarketRunContext` — `src/include/OTL/otl_market_context.h`  
- `otl::ExecutionManifestView` — `src/otl_bridge/ManifestLoader.hpp`

Embedded hosts can use the same manifest view without subprocess; MarketLab may later link Python bindings or a thin RPC — for now **subprocess + JSON + CSV** is the portable baseline.
