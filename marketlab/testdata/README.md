# Minimal OTL fixtures (MarketLab / OTL_Core)

Self-contained **manifest + CSV + OSL** so you can run `OTL_Core` and the MarketLab **Backtest** panel without hunting examples elsewhere.

| File | Role |
|------|------|
| `minimal_manifest.json` | `ExecutionManifest` compatible with `ManifestLoader` — feed **`comprehensive_feed.csv`**, shader **`comprehensive_fixture.osl`**, host **analytics** (`return_column`: `out_0`) |
| `minimal.graph.json` | Same strategy as **Graph IR v1** (`marketlab.graph`); MarketLab **Browse** compiles this to manifest in memory |
| `comprehensive_feed.csv` | ~24 ticks — extended backtest CSV (`price`, `ma10`, …) |
| `comprehensive_fixture.osl` | Surface shader: **`out_0`** = per-bar **simple return** (for analytics + Signals preview wealth line), **`out_1`** price, **`out_2`** ma10 |
| `comprehensive_fixture.oso` | **Generated** — `run_fixture_test.sh` or `oslc` (not committed) |
| `minimal_feed.csv` | Two ticks — for quick experiments with **`minimal_shader.osl`** only |
| `minimal_shader.osl` | Minimal surface shader (price echo); kept for tiny smoke tests |
| `minimal_shader.oso` | **Generated** — run `run_fixture_test.sh` or `oslc` (not committed) |
| `otl3col_feed_a.csv` / `otl3col_feed_b.csv` | **OTL 3-column** pairs for **`marketlab align merge`** / **`run two-feed`** ([PHASE3_ORCHESTRATION.md](../docs/PHASE3_ORCHESTRATION.md)) — overlapping `unix_ts`, not the same layout as `minimal_feed.csv` |
| `phase3_two_feed.graph.json` | **Graph IR** example: **`align_merge`** → **feed** → **shader**; use **`marketlab run graph --workdir . --graph phase3_two_feed.graph.json`** from this folder (needs **`minimal_shader.oso`**) |
| `minimal_stack_manifest.json` / `otl_stack_a.osl` / `otl_stack_b.osl` | **Phase 3.5** — **two-layer** `ShaderGroup` (`out`→`cin`); compile `.osl`→`.oso` from this directory with **`oslc -I…/src/shaders`**, then **`OTL_Core --manifest minimal_stack_manifest.json`** |

## Fetch Yahoo history via MarketLab (optional)

With `pip install -e "../.[feeds]"` from `marketlab/`:

```bash
marketlab-feeds yfinance AAPL -o ./aapl_otl.csv --start 2020-01-01
```

Then point `data_sources` in your manifest at `aapl_otl.csv`. See **[FEEDS.md](../docs/FEEDS.md)**.

## One-shot: compile + run

From the **repository root** (requires a built `oslc` and `OTL_Core`):

```bash
./marketlab/testdata/run_fixture_test.sh
```

Or set the binary explicitly:

```bash
export OTL_CORE_EXE=/path/to/OpenTradingLanguage/build/bin/OTL_Core
./marketlab/testdata/run_fixture_test.sh
```

Successful runs write `tmp_signals.csv` here (gitignored).

### Reading OTL_Core stdout

- **`execution_order: N node(s)`** — manifest lists feed id, shader id, and optional host nodes (`viz` analytics); informational.
- **`CSV … — N row(s)`** — feed loaded; **N** ticks will execute.
- **`searchpath:shader=…`** — directories where **`minimal_shader.oso`** is resolved (must include `testdata`). If you launched from the MarketLab UI, older builds used the UI’s cwd; the app now sets **cwd to the manifest’s folder** so this list matches a CLI run from `testdata/`.
- **`── OTL row loop ──` → exit 0** — init succeeded; ticks ran. Per-tick lines are not printed unless something fails. Use **`--output-signals`** to capture rows to CSV.

## MarketLab UI

1. `export OTL_CORE_EXE=.../build/bin/OTL_Core`
2. `cd marketlab/ui && npm run tauri dev`
3. **Backtest** → manifest path must be a **full absolute path** to `minimal_manifest.json` (same folder as `comprehensive_feed.csv` and compiled `comprehensive_fixture.oso`). After a run, **Signals preview** draws a **wealth line** from `out_0` (returns). Select the **analytics** node (`viz`) to see the same economics in **Parameters** (metrics + chart).

**If you see `could not read manifest` or exit code 1:** OTL_Core resolves **relative** paths from its **current working directory** (often `marketlab/ui` when using Tauri), not from the manifest’s directory — always paste an **absolute** path, e.g.:

```text
/home/you/OpenTradingLanguage/marketlab/testdata/minimal_manifest.json
```

On **WSL**, use Linux paths like `/home/...`, not `C:\...` (unless your OTL_Core is Windows-native and expects that).

## Manual compile (if you skip the script)

```bash
cd /path/to/OpenTradingLanguage
./build/bin/oslc -Isrc/shaders marketlab/testdata/comprehensive_fixture.osl \
  -o marketlab/testdata/comprehensive_fixture.oso
./build/bin/OTL_Core --manifest marketlab/testdata/minimal_manifest.json \
  --output-signals /tmp/minimal_signals.csv
```
