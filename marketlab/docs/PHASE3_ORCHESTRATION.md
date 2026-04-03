# Phase 3 — Alignment & orchestration

**Roadmap:** [ROADMAP_LOOKDEV_PIPELINE.md](./ROADMAP_LOOKDEV_PIPELINE.md) § Phase 3.

## What shipped (minimal slice)

1. **`marketlab.align.merge_inner_primary_otl_csv`** — **Inner join** two OTL **3-column** CSVs (no header) on matching **`unix_ts`**; output rows use **price** and **volume** from the **left** file. Skips `#` comment lines when parsing inputs.
2. **`marketlab.align.filter_otl_csv_by_session`** — **Calendar / session hook:** keep rows whose **local** wall-clock time in an IANA **timezone** falls in **`[session_start, session_end]`** (same calendar day, `HH:MM`). Optional **weekday-only** filter (drops Sat/Sun in that zone).
3. **Graph IR preprocess nodes** — Registry types **`align_merge`** and **`session_filter`** (`backend: python`). **`dispatch_graph_to_manifest(workdir, doc)`** runs preprocess steps in **`execution_order`**, then compiles **feed** + **shader** to an **`ExecutionManifest`**.
4. **CLI** — `marketlab` (also `python -m marketlab`):
   - **`marketlab align merge --left L --right R -o OUT`** — write merged OTL CSV.
   - **`marketlab align session-filter --input IN -o OUT --timezone TZ --session-start HH:MM --session-end HH:MM`** — session filter (optional `--no-weekdays-only`).
   - **`marketlab run backtest --manifest M [--output-signals S]`** — wrapper around **`OTL_CORE_EXE`** (same as Python `run_otl_core`).
   - **`marketlab run two-feed`** — merge two feeds under a **workdir**, write a **generated manifest**, run **`OTL_Core`** (requires **`OTL_CORE_EXE`** and a compiled **`.oso`** for the shader).
   - **`marketlab run graph --workdir W --graph G.graph.json`** — load graph JSON, run Python preprocess nodes, write **`dispatch_manifest.json`**, run **`OTL_Core`** (same binary requirements as **`run two-feed`**). Example: **`testdata/phase3_two_feed.graph.json`** (merge + feed + shader).

## Two-feed example (after `oslc`)

**Inputs must be OTL 3-column** (`unix_ts,price,volume`, no header) — **not** the indexed `minimal_feed.csv` layout (that is a different loader shape). Sample pair: **`testdata/otl3col_feed_a.csv`** and **`testdata/otl3col_feed_b.csv`** (overlapping timestamps).

From repo root, with `oslc` / `OTL_CORE_EXE` on your PATH or exported:

```bash
cd marketlab
pip install -e .

export OTL_CORE_EXE=/path/to/build/bin/OTL_Core
# Compile shader once next to testdata (see testdata/README.md)
./build/bin/oslc -Isrc/shaders testdata/minimal_shader.osl -o testdata/minimal_shader.oso

python -m marketlab run two-feed \
  --workdir testdata \
  --left otl3col_feed_a.csv \
  --right otl3col_feed_b.csv \
  --shader minimal_shader.osl \
  --output-signals phase3_signals.csv
```

Merge keeps **price/volume from the left** file (`otl3col_feed_a.csv`) where timestamps match.

### Troubleshooting paths

`--workdir` is resolved from your **shell’s current directory**. If you `cd marketlab` and mistakenly pass `--workdir marketlab/testdata`, you get a nested `marketlab/marketlab/testdata` path and feeds are not found.

- **From repo root** (`OpenTradingLanguage/`): `--workdir marketlab/testdata`
- **From `marketlab/`**: `--workdir testdata` (not `marketlab/testdata`)

The CLI also searches for relative `--left` / `--right` / `--shader` under **`./testdata/<basename>`** next to the cwd, and if both feeds resolve to the **same directory**, that folder becomes the OTL **working directory** (so manifests and merged CSV align with the feeds).

## Exit criteria (roadmap)

**Met for this phase:** **join-on-time** (inner merge), **session filter** (timezone + window + weekdays), **`run two-feed`**, and **`run graph`** with **`align_merge`** / **`session_filter`** preprocess nodes plus **feed** / **shader** — **no hand-edited manifest JSON** for the merge step when using those commands or the **phase3_two_feed.graph.json** fixture.

**Still future / Phase 4+:** **Tauri** wiring for the same graph from the UI, **graph.json** dispatch from the desktop app without CLI, and richer **graph** topologies (e.g. portfolio nodes) per **[ROADMAP_LOOKDEV_PIPELINE.md](./ROADMAP_LOOKDEV_PIPELINE.md)**.
