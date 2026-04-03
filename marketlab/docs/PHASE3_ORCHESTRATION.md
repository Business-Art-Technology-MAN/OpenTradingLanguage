# Phase 3 — Alignment & orchestration (started)

**Roadmap:** [ROADMAP_LOOKDEV_PIPELINE.md](./ROADMAP_LOOKDEV_PIPELINE.md) § Phase 3.

## What shipped (minimal slice)

1. **`marketlab.align.merge_inner_primary_otl_csv`** — **Inner join** two OTL **3-column** CSVs (no header) on matching **`unix_ts`**; output rows use **price** and **volume** from the **left** file. Skips `#` comment lines when parsing inputs.
2. **CLI** — `marketlab` (also `python -m marketlab`):
   - **`marketlab align merge --left L --right R -o OUT`** — write merged OTL CSV.
   - **`marketlab run backtest --manifest M [--output-signals S]`** — wrapper around **`OTL_CORE_EXE`** (same as Python `run_otl_core`).
   - **`marketlab run two-feed`** — merge two feeds under a **workdir**, write a **generated manifest**, run **`OTL_Core`** (requires **`OTL_CORE_EXE`** and a compiled **`.oso`** for the shader).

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

Full Phase 3 exit still includes **calendar/session** hooks and richer **orchestrator** / graph integration. This slice covers **join-on-time** (timestamp inner join) and a **scripted two-feed → OTL** path **without hand-editing manifest JSON** for the merge step.
