# MarketLab

**MarketLab** is the authoring environment for Open Trading Language (OTL) strategies: a **node graph + code** workflow inspired by DCC **look development** (see [Gaffer](https://www.gafferhq.org/documentation/) and similar tools), adapted for **market models**, **OSL “market shaders”**, and **backtests**.

The **desktop UI** targets **Gaffer-like layout and visual style** (dockable panels, dark theme, node graph chrome) using a **[Tauri](https://tauri.app/)** shell—see [`docs/UI_GAFFER_PARITY.md`](docs/UI_GAFFER_PARITY.md). **Confidential, local-first** operation is a requirement—see [`docs/SECURITY_AND_LOCALITY.md`](docs/SECURITY_AND_LOCALITY.md).

This repository directory is the home for:

- **Product docs** — **graph & signal vision** (`docs/GRAPH_SIGNAL_VISION.md`), **phased roadmap** (`docs/ROADMAP_LOOKDEV_PIPELINE.md`), lookdev workflow (`docs/LOOKDEV_WORKFLOW.md`), **UI parity** (`docs/UI_GAFFER_PARITY.md`), **security & locality** (`docs/SECURITY_AND_LOCALITY.md`).
- **Host integration** — how MarketLab talks to `OTL_Core`, manifests, and signals CSV (`docs/OTL_INTEGRATION.md`). **End-to-end backtester** (UI → subprocess → host post-step): [`docs/BACKTESTER_E2E.md`](docs/BACKTESTER_E2E.md).
- **Feeds** — **yfinance** + CSV normalization → OTL backtest CSV (`docs/FEEDS.md`); `pip install -e ".[feeds]"`.
- **Python package** (`src/marketlab`) — manifest model, future graph engine, and backtest orchestration.

The OTL compiler and execution engine remain in the parent **OpenTradingLanguage** tree (`OTL_Core`, `oslc`, `ManifestLoader`).

## Architecture: OTL vs the MarketLab host

The **node editor** is a visual editor for the same **manifest** (JSON) the runner uses, but **not every node type is executed inside OTL/OSL**. It helps to separate two layers:

### 1. OTL_Core (CSV → OSL → CSV)

- Reads a **manifest**: feeds (`data_sources`), shader nodes (`osl_file`, params), and an **execution order** that OTL interprets as **segments**: each **feed** starts a segment; everything until the **next feed** is the shader chain for that feed’s data.
- For each tick/row it runs **OSL** for those shaders and appends rows to a **signals CSV** (tick, segment, feed, layer, outputs, etc.).
- OTL does **not** implement React Flow concepts by name—it only consumes the manifest fields its C++ loader and row loop were built for.

### 2. MarketLab host (Tauri + TypeScript: graph UI + file glue)

- The graph **saves** to that manifest and **runs** OTL with paths resolved from the project.
- **Host-only** node types are stored in the manifest so one file describes the whole graph, but they are **not** part of the OTL row loop; after OTL finishes, the host may **read** the OTL signals CSV and run a **small post-step** (e.g. portfolio merge, writing extra files)—still **no OSL** in that step.

So: **only the feed → shader pipeline runs through OTL/OSL.** The rest is **orchestration and post-processing** around it.

### Node types (conceptual)

| UI / manifest idea | Who runs it? |
|--------------------|--------------|
| **Feed** | OTL loads the feed CSV per segment. |
| **Shader** | OTL executes OSL for that segment. |
| **Portfolio** | **Not** OTL. Host filters/joins OTL’s CSV after the run (e.g. by `layer_id`), using params you set in the graph. |
| **Output** (sink) | **Not** OTL. Host writes a chosen CSV snapshot to `file_path` after the run. |
| **Analytics** | **Not** OTL. After the run, host reads OTL or portfolio CSV and computes **wealth curve + risk stats** (annualized return/vol, Sharpe, max drawdown); extensible in `ui/src/analyticsMetrics.ts`. |

Execution-order rules for OTL segments (each feed must have at least one shader with `osl_file` before the next feed) are enforced by OTL; host nodes are ordered for clarity and for the post-run pipeline—see [`docs/OTL_INTEGRATION.md`](docs/OTL_INTEGRATION.md) and parent [`../docs/OTL_IO_CONTRACTS.md`](../docs/OTL_IO_CONTRACTS.md) for CSV columns and contracts.

### End-to-end (simplified)

```mermaid
flowchart LR
  subgraph editor [Node editor]
    F[Feeds]
    S[Shaders]
    P[Portfolio]
    O[Output sink]
    A[Analytics]
  end

  subgraph otl [OTL_Core]
    M[Manifest JSON]
    CSVin[Feed CSVs]
    OSL[OSL shaders]
    CSVout[Signals CSV]
  end

  subgraph host [MarketLab host]
    PM[Post-run pipeline]
    Files[Extra CSV files]
    Viz[Charts & stats]
  end

  F --> M
  S --> M
  P -.-> M
  O -.-> M
  A -.-> M

  M --> otl
  CSVin --> otl
  OSL --> otl
  otl --> CSVout

  CSVout --> PM
  P --> PM
  O --> PM
  PM --> Files
  PM --> Viz
  A --> Viz
```

Solid lines into OTL are what the engine consumes for the row loop. Dotted lines mean those nodes are **in the manifest** for authoring and for the **post-run** step, not for OSL execution inside OTL.

**Practical takeaway:** treat an **OTL segment** as *one feed + its shader chain in order*. Treat **portfolio / output / analytics** as *host layer*: composition, file I/O, and reporting after OTL writes the primary signals file. For analytics, configure **`return_column`** (default `out_0`) to a column of **per-period simple returns**; strategy P&L is normally derived in OSL or post-processed to match that convention.

**Step-by-step run behavior** (Tauri commands, path resolution, when portfolio/sinks/analytics run): [`docs/BACKTESTER_E2E.md`](docs/BACKTESTER_E2E.md).

## Quick start (developers)

```bash
cd marketlab
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
# Optional — yfinance + CSV adapters for OTL feeds:
# pip install -e ".[feeds]"
python -c "from marketlab.manifest import ExecutionManifest; print(ExecutionManifest(strategy_name='demo', version='1', execution_order=[], nodes=[]))"
```

Set `OTL_CORE_EXE` to your built `OTL_Core` binary when running backtests (see `docs/OTL_INTEGRATION.md`).

## Layout

| Path | Purpose |
|------|---------|
| `docs/GRAPH_SIGNAL_VISION.md` | **North star:** DCC-style node graph, signals, risk/portfolio as signals, OTL as one engine. |
| `docs/ROADMAP_LOOKDEV_PIPELINE.md` | **Phased plan:** USD/OSL/Blender-inspired stack, IR → data → canvas → risk → viz. |
| `docs/LOOKDEV_WORKFLOW.md` | Feature pillars and user-facing workflow (Gaffer-inspired). |
| `docs/UI_GAFFER_PARITY.md` | Layout and style parity with Gaffer; Tauri front-end spec. |
| `docs/SECURITY_AND_LOCALITY.md` | Confidential model dev; local-first and Tauri security notes. |
| `docs/OTL_INTEGRATION.md` | Subprocess, env vars, manifest JSON, CSV outputs. |
| `docs/BACKTESTER_E2E.md` | **Backtester:** UI run → `OTL_Core` → OTL / Log → optional host pipeline (portfolio, sinks, analytics, preview). |
| `docs/FEEDS.md` | **yfinance** + CSV → OTL 3-column feed; `marketlab-feeds` CLI. |
| `docs/PHASE3_ORCHESTRATION.md` | **Phase 3:** `align merge` / `session-filter`, `run two-feed`, `run graph` (graph JSON + OTL_Core). |
| `src/marketlab/` | Python package: manifest schema, future graph and runners. |
| `ui/` | **Tauri** desktop shell (Vite + TS); Gaffer-like layout — see [`ui/README.md`](ui/README.md). |
| `docs/MILESTONE_UI_V1.md` | First UI milestone checklist (parity + locality). |
| `testdata/` | **Minimal OTL fixtures** (`minimal_manifest.json`, CSV, OSL) + `run_fixture_test.sh` — see [`testdata/README.md`](testdata/README.md). |

## License

Align with the parent OpenTradingLanguage project (BSD-3-Clause where applicable).
