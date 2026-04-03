# Backtester: end-to-end behavior

This document describes how a strategy run goes from **authoring** in MarketLab through **OTL_Core** and optional **host post-processing**, to **artifacts and previews**. It complements [`OTL_INTEGRATION.md`](./OTL_INTEGRATION.md) (env vars, subprocess, CSV contracts) and [`MANIFEST_GRAPH_WORKFLOW.md`](./MANIFEST_GRAPH_WORKFLOW.md) (graph vs manifest editing).

## Roles

| Layer | Responsibility |
|--------|----------------|
| **OTL_Core** | Reads **ExecutionManifest** JSON, loads **feed CSVs**, runs **OSL** per segment in **execution order**, writes the primary **signals CSV** when `--output-signals` is set. |
| **MarketLab UI (Tauri)** | Edits manifest and graph, resolves paths, spawns OTL_Core, shows **stdout/stderr** in **OTL / Log**, reads the signals file, runs **host-only** steps (portfolio, output sinks, analytics). |
| **Python (`marketlab.backtest`)** | Optional **CLI / tests** that call `OTL_Core` the same way (`OTL_CORE_EXE`, `--manifest`, `--output-signals`). |

Only the **feed → shader** pipeline executes inside OTL/OSL. **Portfolio**, **output_sink**, and **analytics** nodes exist in the manifest for authoring and for **post-run** logic in the UI; they do not run as OSL inside OTL’s row loop.

## Preconditions

1. **`OTL_CORE_EXE`** points at a built `OTL_Core` binary (the Backtest shelf shows whether it is set).
2. **Manifest path** — absolute path, or a path that resolves after canonicalization (Tauri runs OTL with `cwd` = the manifest’s directory so shader search paths match CLI usage from that folder).
3. **Feed CSVs** — paths in the manifest must be valid from that same working-directory story (often manifest-relative).
4. **Compiled shaders** — for `osl_file` nodes, the corresponding **`.oso`** must be discoverable on OTL’s shader search path (compile with `oslc`; MarketLab can run compile-on-save from the **OSL / OTL** tab — see [`OTL_INTEGRATION.md`](./OTL_INTEGRATION.md)).

## Happy path (desktop UI)

1. **Open or create** a manifest (**Browse…** / **New…** in the Run shelf). The **Graph** tab shows the execution graph; **Parameters** edits JSON-level fields and node params.
2. Optionally set **Output signals CSV** — relative paths are resolved **relative to the manifest file’s directory**, consistent with OTL_Core when run with `cwd` = that directory.
3. **Run backtest** invokes the Tauri command `run_otl_backtest` → `OTL_Core --manifest <abs> [--output-signals <path>]`.
4. **OTL / Log** (below the workspace tabs) shows **exit code**, **stdout**, and **stderr**. Non-zero exit is highlighted.
5. On **success** with an output path set, the UI **reads** the written CSV, refreshes the **Signals preview**, and, if the loaded manifest includes **portfolio**, **output_sink**, or **analytics** nodes, runs the **host output pipeline** (see below).

Browser-only `npm run dev` cannot spawn OTL_Core; use `npm run tauri dev` for full behavior.

## Host output pipeline (after OTL returns zero)

When the in-memory manifest has host node types, `persistHostOutputsAfterBacktest`:

1. **Reads** the OTL signals CSV text from the resolved output path.
2. **`runHostOutputPipeline`** — builds a map of CSV texts keyed by logical source: starts from OTL output (`otl`), applies **portfolio** nodes (filter by `layer_id` / `upstream_ids` / `source_key`), then **output_sink** selections (which upstream text to materialize).
3. **Writes** portfolio artifact files and output-sink files via **`write_text_file`** at paths resolved like OTL (manifest-directory-relative).
4. **`runAnalyticsPipeline`** — computes metrics from the chosen CSV columns (e.g. **return_column**), updates the **Analytics** section in Parameters, and surfaces warnings in the log.

If any step fails (missing file, I/O error), messages go to **OTL / Log** without blocking the rest of the OTL run (OTL already finished).

## Python parity

`marketlab.backtest.run_otl_core` runs the same argv shape as the UI. Use it for scripts and CI; set **`OTL_CORE_EXE`** the same way.

## Quick mental model

```mermaid
sequenceDiagram
  participant User
  participant UI as MarketLab UI
  participant OTL as OTL_Core
  participant FS as Filesystem

  User->>UI: Run backtest
  UI->>OTL: subprocess (manifest, optional output CSV)
  OTL->>FS: read feeds, load OSO
  OTL->>FS: write signals CSV
  OTL-->>UI: exit code, stdout, stderr
  UI->>User: OTL / Log
  alt success and output path and host nodes
    UI->>FS: read signals CSV
    UI->>UI: portfolio / sinks / analytics
    UI->>FS: write extra CSVs
    UI->>User: preview + analytics UI
  end
```

## Related references

- [`../README.md`](../README.md) — architecture split (OTL vs host), node-type table.
- [`OTL_INTEGRATION.md`](./OTL_INTEGRATION.md) — `OTL_CORE_EXE`, `oslc`, path rules, compile-on-save.
- [`FEEDS.md`](./FEEDS.md) — producing OTL-shaped feed CSV from Yahoo or arbitrary OHLCV.
- [`../testdata/README.md`](../testdata/README.md) — minimal fixture manifest + script to smoke-test OTL_Core.
