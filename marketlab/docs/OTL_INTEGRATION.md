# OTL integration (MarketLab ↔ OpenTradingLanguage)

MarketLab drives the OTL stack built in the **parent repository**. This document is the contract for subprocess-based tools and future UI.

## Product vision and OTL’s place

MarketLab aims for a **DCC lookdev–style node graph**: time-series sources, transforms, alignment, **signal** nodes, **risk and portfolio** stages (conceptually **another signal**), and analysis / export nodes — **one unified graph**, not separate tools. See **[GRAPH_SIGNAL_VISION.md](./GRAPH_SIGNAL_VISION.md)** for the full model.

**OTL_Core** is the **current** batch runner for **ExecutionManifest** JSON; **OSL** is the right implementation for **some** nodes (compiled market shaders). Other node families may execute **outside** OSO; that is a **per-node backend** choice. The **graph and manifest** evolve together — today’s manifest is **execution-oriented**; richer **typed ports** and node kinds are **targets**, not yet required for every integration read-through.

This document stays focused on **what works today**: paths, env vars, manifest keys, CSV I/O, and the Tauri UI hooks.

For **I/O robustness goals** (named vs positional boundaries, execution vs analysis time semantics, shader output vs analytics), see the parent repo **[OTL_IO_REQUIREMENTS.md](../../docs/OTL_IO_REQUIREMENTS.md)** alongside **[OTL_IO_CONTRACTS.md](../../docs/OTL_IO_CONTRACTS.md)**.

For a **phased implementation plan** (graph IR, data plane, Blender-like node editor, orchestration), see **[ROADMAP_LOOKDEV_PIPELINE.md](./ROADMAP_LOOKDEV_PIPELINE.md)**.

**OSL shader groups (layers + connections):** Open Shading Language defines **shader groups** as an **ordered sequence of layers** with **connections** between outputs and inputs ([*The Big Picture* §2.3](https://open-shading-language.readthedocs.io/en/main/bigpicture.html#shader-groups-layers-and-connections), [Chapter 9 — Describing shader groups](https://open-shading-language.readthedocs.io/en/main/shadergroups.html)). OTL’s plan to match that model in the runner is **[ROADMAP_LOOKDEV_PIPELINE.md](./ROADMAP_LOOKDEV_PIPELINE.md)** § **Phase 3.5 — Shader group execution layer**; status: **[OTL_IMPLEMENTATION_STATUS.md](../../docs/OTL_IMPLEMENTATION_STATUS.md)**.

**Getting market data into `data_sources`:** use **[FEEDS.md](./FEEDS.md)** (`yfinance` and CSV normalization → OTL 3-column CSV).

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

**`data_sources` CSV files** must match the **OTL backtest CSV** layout (`TickSample` / no header, three columns) in **[OTL_IO_CONTRACTS.md](../../docs/OTL_IO_CONTRACTS.md)**. To **generate** compatible files from Yahoo or OHLCV exports, use **[FEEDS.md](./FEEDS.md)** (`marketlab-feeds` or the MarketLab **Feeds** panel).

**Python:** build manifests with `marketlab.manifest.ExecutionManifest.to_dict()` so the shape stays aligned.

### Graph IR v1 (compiler)

Editable **graph documents** (separate from raw manifest JSON) live in `marketlab.graph`: **`GraphDocument`** with `graph_version: "1"`, **`execution_order`**, **`nodes`** (`type` + `params`), optional **`edges`**, and the same **`getattribute_bindings` / `probe_targets`** passthrough as the manifest.

- **`marketlab.graph.NODE_TYPES`** — registry entries for **`feed`** (`csv_path` required) and **`shader`** (`family`, `node_type`, `scope` required; **`osl_file`** optional so host manifest rows validate). **`backend`** on each entry is documentary (`otl` today); **typed input/output port names** (e.g. `TickSeries`) are a **Phase 1+ / roadmap** item, not yet in the Python registry.
- **`compile_graph_to_manifest(doc)`** → **`ExecutionManifest`** for OTL_Core (`marketlab/graph/compiler.py`).
- **`manifest_to_graph(manifest)`** — inverse lift from an **ExecutionManifest** (`marketlab/graph/compiler.py`).

**MarketLab UI:** The manifest path field can load **`graph_version`** JSON (Graph IR v1); it compiles in-memory to OTL execution manifest. **Export graph…** writes Graph IR from the loaded strategy (ordering constraints align with `manifest_to_graph` for the subset the UI serializes). The **TypeScript** graph layer (`marketlab/ui/src/graphIr.ts`) may use **more node kinds** in the editor (e.g. portfolio, output sink, analytics) than the **Python** registry; the UI still persists a valid **ExecutionManifest** for OTL and documents host-only behavior separately — see **[BACKTESTER_E2E.md](./BACKTESTER_E2E.md)**.

**Phase 3.5 (multi-layer stack):** If **`execution_order`** lists **multiple** `nodes[]` entries with **`osl_file`** after a feed (e.g. `feed, stk_a, stk_b`), **`OTL_Core`** builds one **`ShaderGroup`** with **`ConnectShaders(layer_i, "out", layer_{i+1}, "cin")`**. Layer **0** has no incoming connection; layers **1…N−1** must declare **`vector cin`** (see **`marketlab/testdata/otl_stack_b.osl`**). The **signals CSV** uses the **last** layer’s id and primary non-closure output. **Fixture:** **`minimal_stack_manifest.json`** — compile **`otl_stack_*.osl`** from **`testdata/`** with **`oslc -I…/src/shaders`** (same pattern as **`run_fixture_test.sh`**). Single-layer manifests behave as before.

#### Mapping rules (Graph IR → ExecutionManifest)

| `GraphNode.type` | `compile_graph_to_manifest` behavior |
|------------------|--------------------------------------|
| **`feed`** | For id `N`, sets **`data_sources[N]`** = `params["csv_path"]`. `N` must appear in **`execution_order`**. |
| **`shader`** | Emits one **`ManifestNode`** with `id`, `family`, `node_type`, `scope`, optional `osl_file`, and **`params`** = all keys other than the reserved shader keys (`family`, `node_type`, `scope`, `osl_file`). |

Inverse direction **`manifest_to_graph`**: walks **`execution_order`** in order. Each id must be either a key of **`data_sources`** (becomes a **`feed`** node) or the id of a row in **`nodes[]`** (becomes a **`shader`** graph node, including rows whose **`family`** is **`host`** — the graph type name **`shader`** here means “manifest `nodes[]` row”, not strictly “OSL surface shader”). **Feeds** are not listed in **`nodes[]`**; they appear only under **`data_sources`**.

#### Round-trip guarantees

- **Registry validation:** `compile_graph_to_manifest` calls **`validate_node_params`** for each node; unknown **`type`** or missing required params → **`ValueError`**.
- **Manifest ↔ graph (Python):** **`manifest_to_graph(m)` → `compile_graph_to_manifest(g)`** reproduces **`m`** when:
  - every id in **`execution_order`** is accounted for as a **feed** or **`nodes[]`** entry, and  
  - the document is compatible with the two-type lift above.  
  **Contract tests:** `marketlab/tests/test_graph_ir.py` (including **`testdata/minimal_manifest.json`** / **`minimal.graph.json`**).
- **Pure feed + OTL shader graph:** A **`GraphDocument`** that uses only **`feed`** and **`shader`** nodes with OTL shader params (`family` / `node_type` / `scope` / `osl_file`) round-trips to a graph **equal** to the original document (`test_graph_document_equality_roundtrip_feed_shader_only`).

Edges in Graph IR v1 are **optional**; the compiler does not require them to build the OTL manifest.

#### Phase 1 exit (documentation + tests)

Phase 1 **exit criteria** in **[ROADMAP_LOOKDEV_PIPELINE.md](./ROADMAP_LOOKDEV_PIPELINE.md)** are satisfied by: mapping rules and round-trip scope **in this section**, **`NODE_TYPES`** + compiler in **`marketlab/graph/`**, and tests in **`test_graph_ir.py`**.

---

## Running a backtest (CLI)

```bash
"$OTL_CORE_EXE" --manifest /path/to/manifest.json --output-signals /path/to/signals.csv
```

Exit code non-zero → surface stderr to the user (compile/runtime errors).

### `No .oso file could be found for shader "…"` (exit code 1)

The runtime loads **compiled** OSL (`<stem>.oso`), not the `.osl` source. For `nodes[].osl_file` pointing at `foo/bar/MyShader.osl`, OSL searches for **`MyShader.oso`** on the shader search path (derived from the manifest directory and the resolved `.osl` path — see `build_shader_searchpath` in `src/otl_core/otl_run.cpp`). **Compile first**, typically **next to the `.osl`**:

```bash
# From repo root; stdosl.h lives under src/shaders
build/bin/oslc -Isrc/shaders path/to/MyShader.osl -o path/to/MyShader.oso
```

In **MarketLab**, saving an `.osl` file runs **`compile_osl_shader`** after write (see `marketlab/ui/src-tauri/src/commands.rs`). If you only edited the manifest or copied OSL without running `oslc`, you will see this error until a matching `.oso` exists.

---

## Signals CSV

Format is fixed for `otl::CsvTickShaderSink`; see **[OTL_IO_CONTRACTS.md](../../docs/OTL_IO_CONTRACTS.md)** in the parent repo for header and column semantics.

Downstream **P&L or metrics** are not produced by `OTL_Core`; MarketLab or notebooks post-process the CSV.

---

## `TickSample` / feed layout

Shaders read market state via host streams; for OHLCV-style feeds the host may expose `vector3` as `(unix_ts, close, volume)` when `unix_ts` is non-zero — see `OTL_IO_CONTRACTS.md`.

---

## MarketLab UI (Tauri)

The desktop app (`marketlab/ui/`) runs the same command line as above via Rust **`std::process::Command`**:

1. Set **`OTL_CORE_EXE`** to the `OTL_Core` binary **before** starting the app (the **Backtest** panel shows whether it is set).
2. Enter **absolute paths** to the manifest JSON and, optionally, the output signals CSV.
3. **Run backtest** calls `run_otl_backtest` → stdout/stderr appear in the **OTL / Log** strip (below the center workspace tabs).

Browser-only `npm run dev` cannot spawn `OTL_Core`; use **`npm run tauri dev`**.

The UI also exposes **`read_signals_csv_preview`** (Tauri command): given manifest path + output CSV path, it resolves the CSV (same relative-to-manifest rules as OTL_Core when cwd is the manifest folder), reads the file, and returns the header plus the first *N* data rows for the **Signals preview** table.

**File pickers** (`@tauri-apps/plugin-dialog`): **Browse…** uses the system **open** dialog for `.json` manifests; **Save as…** uses the **save** dialog for the output `.csv` path. Capabilities include `dialog:allow-open` and `dialog:allow-save`.

**Manifest editing:** create or update strategy JSON from the **Parameters** shelf — **New…** writes a starter manifest; with no node selected, edit `strategy_name`, **Add feed…** / **Add shader…**, and **execution_order**. See [MANIFEST_GRAPH_WORKFLOW.md](./MANIFEST_GRAPH_WORKFLOW.md).

**Shader editing** (`read_text_file` / `write_text_file`): use the **OSL / OTL** tab in the center workspace (next to **Graph**) to load and save UTF-8 **`.osl` / `.otl`** on disk.

**Compile on save** (`compile_osl_shader`): after a successful save of a **`.osl` / `.otl`** file, the app runs **`oslc`** with:

| Resolution | Env / rule |
|------------|------------|
| Include path (`-I`) | **`OSL_INCLUDE_DIR`** (folder containing `stdosl.h`), or **`OTL_CORE_EXE`** → parent `build/bin` → repo root → **`src/shaders`** |
| `oslc` binary | **`OSLC_EXE`**, or **`build/bin/oslc`** next to **`OTL_CORE_EXE`**, else **`oslc`** on `PATH` |

Output is **`<stem>.oso`** beside the source file. Compiler messages appear in the same **OTL / Log** strip (visible on both **Graph** and **OSL / OTL** tabs); non-zero exit is highlighted.

---

## Related C++ types

- `otl::MarketRunContext` — `src/include/OTL/otl_market_context.h`  
- `otl::ExecutionManifestView` — `src/otl_bridge/ManifestLoader.hpp`

Embedded hosts can use the same manifest view without subprocess; MarketLab may later link Python bindings or a thin RPC — for now **subprocess + JSON + CSV** is the portable baseline.
