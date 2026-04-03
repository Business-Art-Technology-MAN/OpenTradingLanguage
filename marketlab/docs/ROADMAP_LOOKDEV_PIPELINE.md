# Roadmap: DCC / VFX lookdev pipeline for MarketLab & OTL

This is a **phased plan** to evolve the codebase toward **[GRAPH_SIGNAL_VISION.md](./GRAPH_SIGNAL_VISION.md)** using patterns from open **VFX / DCC** stacks. It is meant to be **worked top-to-bottom** within each phase; later phases assume earlier **contracts** exist.

**Related docs**

| Area | Documents |
|------|-----------|
| **Vision / workflow** | [GRAPH_SIGNAL_VISION.md](./GRAPH_SIGNAL_VISION.md), [LOOKDEV_WORKFLOW.md](./LOOKDEV_WORKFLOW.md), [MANIFEST_GRAPH_WORKFLOW.md](./MANIFEST_GRAPH_WORKFLOW.md) |
| **I/O contracts & requirements (parent repo)** | [OTL_IO_REQUIREMENTS.md](../../docs/OTL_IO_REQUIREMENTS.md) — *robustness, named vs positional, execution vs analysis*; [OTL_IO_CONTRACTS.md](../../docs/OTL_IO_CONTRACTS.md); [OTL_IMPLEMENTATION_STATUS.md](../../docs/OTL_IMPLEMENTATION_STATUS.md) |
| **OSL reference (language model)** | [Open Shading Language — *The Big Picture*](https://open-shading-language.readthedocs.io/en/main/bigpicture.html) — **shader groups**, **layers**, **connections** (`ConnectShaders`), and how **complex networks** are built from small shaders; [Chapter 9 — Describing shader groups](https://open-shading-language.readthedocs.io/en/main/shadergroups.html). OTL’s **shader-group execution layer** (below) should track this model. |
| **MarketLab integration** | [OTL_INTEGRATION.md](./OTL_INTEGRATION.md), [FEEDS.md](./FEEDS.md), [PHASE2_CLOSE_PLAN.md](./PHASE2_CLOSE_PLAN.md), [PHASE2_MINIMAL_INPUT_PLAN.md](./PHASE2_MINIMAL_INPUT_PLAN.md), [PHASE3_ORCHESTRATION.md](./PHASE3_ORCHESTRATION.md), [BACKTESTER_E2E.md](./BACKTESTER_E2E.md), [UI_GAFFER_PARITY.md](./UI_GAFFER_PARITY.md) |

---

## 1. Open-source reference stack (what to steal from)

| Reference | Role in industry | What we take for MarketLab / OTL |
|-----------|------------------|----------------------------------|
| **[Universal Scene Description (USD)](https://openusd.org/)** | Non-destructive **composition**, layering, interchange | **Ideas:** stable **layered** documents (base graph + overrides), **asset paths** and **variants** (strategy variants), optional **export** to USD or other interchange **later** — not a requirement to embed USD in v1. |
| **[Open Shading Language (OSL)](https://github.com/AcademySoftwareFoundation/OpenShadingLanguage)** | Shader authoring, **LLVM** bytecode (`.oso`), portable execution | **Core:** OTL already builds on OSL; **extend** with GA ops, **market** globals, **signal outputs**. Keep **`oslc`** + **`OTL_Core`** as the **signal shader** backend. **Composition model:** see OSL [*The Big Picture*](https://open-shading-language.readthedocs.io/en/main/bigpicture.html) — **shader groups** = ordered **layers**; **connections** between layer outputs and inputs form a **DAG**. OTL today instantiates **one** surface layer per segment; **Phase 3.5** closes the gap with a dedicated **execution layer** (below). |
| **[Blender](https://www.blender.org/) node editor** | **Sockets**, **noodles**, **add/search**, selection, groups | **UX target:** [Nodes manual](https://docs.blender.org/manual/en/latest/interface/controls/nodes/index.html) — interaction depth for **canvas** editing (not just forms). |
| **Gaffer** (already in [UI_GAFFER_PARITY.md](./UI_GAFFER_PARITY.md)) | **Layout**, spreadsheet, **execution** graphs | **Chrome and density** for panels; **execution** mindset for **dirty / graph hash** runs. |
| **OpenColorIO / Imath / OpenImageIO** (ASWF ecosystem) | Color, math, I/O | **Patterns:** typed **data**, **transform** pipelines; OTL already uses OIIO paths in places — extend **typed** series I/O where useful. |
| **Analytics / viz** (e.g. **Arrow**, **Parquet**, notebooks, chart libs) | Large tables, stats, plots | **Nodes** that **read** signal outputs and **write** Parquet/CSV/plots — **same graph**, **outside OSO** if needed ([GRAPH_SIGNAL_VISION.md](./GRAPH_SIGNAL_VISION.md) principle 5). |

**Principle:** Prefer **open formats and clear IR** (graph JSON, Arrow for big tables) so **Blender/Gaffer-style UX** can sit on top without vendor lock-in.

---

## 2. Guiding rules for sequencing work

1. **Contract before canvas** — Define **node kinds**, **port types**, and **serialization** (graph document) **before** investing in a heavy **node editor** library.
2. **One runner contract** — Every executable node declares **inputs/outputs** and **backend** (`otl` | `python` | `native`); the **orchestrator** topologically sorts and dispatches.
3. **OTL_Core stays honest** — Extend **`ManifestLoader` / OTL_Core** only when the **runtime** truly needs it; **Python-side** simulation of new nodes is fine until OTL catches up.
4. **Incremental IPR** — Aim for **fast preview** on a **window** of ticks **before** full backtest, even if the first version is “re-run subgraph.”
5. **Docs track code** — Each phase updates **OTL_INTEGRATION**, **LOOKDEV_WORKFLOW** backlog, and this roadmap **exit criteria**. I/O design decisions should stay aligned with **[OTL_IO_REQUIREMENTS.md](../../docs/OTL_IO_REQUIREMENTS.md)** and **[OTL_IO_CONTRACTS.md](../../docs/OTL_IO_CONTRACTS.md)**.

---

## 3. Phases (systematic order)

### Phase 0 — Baseline (exit criteria met)

**Goal:** Reproducible OTL path from manifest → signals CSV.

| Track | Work |
|-------|------|
| Parent repo | `OTL_Core`, `oslc`, `ManifestLoader`, [OTL_IO_CONTRACTS.md](../../docs/OTL_IO_CONTRACTS.md), [OTL_IO_REQUIREMENTS.md](../../docs/OTL_IO_REQUIREMENTS.md) |
| MarketLab | Tauri shell, manifest path, backtest, **manifest builder** ([MANIFEST_GRAPH_WORKFLOW.md](./MANIFEST_GRAPH_WORKFLOW.md)), shader save + compile |

**Exit:** New developer can run **fixture** + **desktop** backtest per **OTL_INTEGRATION** — satisfied; see **[BACKTESTER_E2E.md](./BACKTESTER_E2E.md)** for the full UI → OTL → log flow.

---

### Phase 1 — Graph intermediate representation (IR)

**Goal:** A **first-class graph document** (not only `ExecutionManifest`) that can **round-trip** to/from the current manifest **and** grow.

**Status:** **Exit criteria met** — `marketlab.graph` Graph IR v1, registry (`feed`, `shader`), **`compile_graph_to_manifest`** / **`manifest_to_graph`**, **`graph_document_from_dict`**, tests in **`tests/test_graph_ir.py`**, mapping and round-trip scope in **[OTL_INTEGRATION.md](./OTL_INTEGRATION.md)** § Graph IR v1.

| Deliverable | Notes |
|-------------|--------|
| **Node type registry** | **Done (v1):** `NODE_TYPES` with **`backend`** and **`required_params`**. **Future:** typed **input/output port names** (roadmap table). |
| **Graph JSON schema** (v1) | **Done:** `GraphDocument` + optional **`edges`**; **OSL-style layer stacks + `ConnectShaders` parity** → **Phase 3.5**. |
| **Compiler: Graph IR → ExecutionManifest** | **Done** — OTL_Core unchanged; manifest is projection (`marketlab/graph/compiler.py`). |
| **Python API** | **Done:** `marketlab.graph` load/save/compile/migrate via **`graph_document_from_dict`** / **`to_dict`**. |

**Code touchpoints:** `marketlab/src/marketlab/graph/`, `marketlab/tests/test_graph_ir.py`, **OTL_INTEGRATION.md** (Graph IR v1).

**Exit (checklist):**

- [x] Unit tests **round-trip** minimal graph ↔ manifest (`test_graph_ir.py`, `testdata/minimal_manifest.json`, `minimal.graph.json`).
- [x] **Document** mapping rules and round-trip guarantees in **OTL_INTEGRATION.md** § Graph IR v1.
- [ ] **Typed ports** on the registry — intentionally **deferred** (see Phase 4 / registry evolution in this roadmap).

---

### Phase 2 — Data plane: sources & canonical types (**CSV-first**)

**Goal:** **Texture-node** analog: pluggable **readers** → **canonical** representation → **OTL backtest CSV** on disk (what `data_sources` references). **Scope for the active roadmap:** **CSV file flows only** (feeds and normalization). **Parquet, Feather, and FIX** are **out of scope** until Phase 2 CSV exit criteria are met; track them under **Deferred** below.

**Status:** **Exit criteria met** — canonical **`OtlCsv3Row`** / **`write_otl_csv_3col`**; yfinance + normalize + CLI + legacy script audit; offline tests (`test_yfinance_feed`, `test_otl_csv`, `test_csv_adapter`); **FEEDS.md** / **OTL_INTEGRATION** updated; see **[PHASE2_CLOSE_PLAN.md](./PHASE2_CLOSE_PLAN.md)**.

**Rationale:** OTL_Core’s primary feed path is **in-memory / CSV** per [OTL_IO_CONTRACTS.md](../../docs/OTL_IO_CONTRACTS.md). Harden **named semantics and robustness** at CSV boundaries per **[OTL_IO_REQUIREMENTS.md](../../docs/OTL_IO_REQUIREMENTS.md)** before adding binary wire formats.

**Started:** **[FEEDS.md](./FEEDS.md)** — `marketlab.feeds` with **yfinance** + **OHLCV CSV → OTL 3-column** (`pip install -e ".[feeds]"`, CLI `marketlab-feeds`).

**Close-out plan (tasks + exit checklist):** **[PHASE2_CLOSE_PLAN.md](./PHASE2_CLOSE_PLAN.md)**. **Minimal-input runbook:** **[PHASE2_MINIMAL_INPUT_PLAN.md](./PHASE2_MINIMAL_INPUT_PLAN.md)**.

**Exit (checklist):**

- [x] **Canonical write path** — all OTL feed file writers use **`write_otl_csv_3col`** (`yfinance`, `csv_adapter`; `scripts/yfinance_to_otl_csv.py` delegates to CLI).
- [x] **Tests** — `test_otl_csv`, `test_csv_adapter`, offline **`test_yfinance_feed`**; normalize missing date column error path.
- [x] **Docs** — **FEEDS.md** Phase 2 subsection; **OTL_INTEGRATION** `data_sources` + FEEDS link.
- [x] **EOL** — **`run_fixture_test.sh`** remains the manual OTL smoke (optional); Parquet/FIX remain **Deferred** below.

| Deliverable | Notes |
|-------------|--------|
| **Canonical tick type (Python)** | **`OtlCsv3Row`** / OTL 3-column row — shared write path in `marketlab.feeds.otl_csv`; aligns with `TickSample` / `load_from_backtest_csv` ([OTL_IO_CONTRACTS.md](../../docs/OTL_IO_CONTRACTS.md)). |
| **CSV → OTL** | Baseline: **no-header** 3-column file for OTL; **normalize** adapter for broker/Yahoo-shaped OHLCV CSV ([FEEDS.md](./FEEDS.md)). |
| **Yahoo (yfinance)** | **Done** — emits OTL-compatible CSV via `marketlab.feeds.yfinance`. |
| **Tauri / CLI glue** | Feeds panel + `marketlab-feeds` CLI stay the **supported** paths to produce feed CSVs. |
| **Tests & docs** | Golden paths for normalize + yfinance; **FEEDS.md** + **OTL_INTEGRATION** stay the operator reference. |

**Deferred (after Phase 2 CSV exit):**

| Item | Notes |
|------|--------|
| **Parquet / Feather** | Reader → OTL CSV materialization or native `IMarketSeriesSource` — see [OTL_IMPLEMENTATION_STATUS.md](../../docs/OTL_IMPLEMENTATION_STATUS.md). |
| **FIX / other venues** | Stub **adapter** interfaces only when the CSV-first pipeline is stable. |

**Exit:** **CSV-only:** Any supported **source** path materializes a **valid OTL `data_sources` CSV**; optional **Python-only** source steps still **compile** to manifest paths OTL can load. Multi-format ingestion is **not** required for exit.

---

### Phase 3 — Alignment & transform nodes (Python-first)

**Goal:** **Alignment / aggregate** nodes as **first-class** with **typed ports**.

**Shipped:** **[PHASE3_ORCHESTRATION.md](./PHASE3_ORCHESTRATION.md)** — `marketlab align merge`, **`align session-filter`**, **`marketlab run backtest`**, **`run two-feed`**, **`run graph`** (Graph IR with **`align_merge`** / **`session_filter`** preprocess + OTL_Core).

| Deliverable | Notes |
|-------------|--------|
| **Resample / join-on-time** | **Inner join** on **`unix_ts`** for two OTL 3-column CSVs (`marketlab.align`); tests in `tests/test_align_merge.py`. |
| **Calendar / session** hooks | **`filter_otl_csv_by_session`** + CLI **`align session-filter`**; graph node **`session_filter`** in **`marketlab.graph.dispatch`**. |
| **Orchestrator** | **`python -m marketlab`**: `align merge`, `align session-filter`, `run backtest`, `run two-feed`, **`run graph`** (preprocess + manifest + OTL_Core). See **PHASE3_ORCHESTRATION.md**. **Tauri**-driven graph run remains Phase 4. |

**Exit (full Phase 3):** End-to-end **two-source** example: merge → OTL shader → CSV **without** hand-editing manifest JSON for wiring — **met** via **`run two-feed`** and **`run graph`** with **`testdata/phase3_two_feed.graph.json`**; **UI** graph orchestration remains **Phase 4**.

---

### Phase 3.5 — Shader group execution layer (OSL-aligned OTL “render” pass)

**Goal:** Bring OTL’s runner in line with OSL’s **composition model**: a **shader group** is an **ordered sequence of layers**; **outputs of earlier layers connect to inputs of later layers**, building a **shader network / DAG** ([OSL *The Big Picture*, §2.3](https://open-shading-language.readthedocs.io/en/main/bigpicture.html#shader-groups-layers-and-connections)). See also [Chapter 9 — Describing shader groups](https://open-shading-language.readthedocs.io/en/main/shadergroups.html).

**Why:** Today **`OTL_Core`** builds a **single** `Shader()` into one `ShaderGroup` per segment and walks **one** feed’s CSV ([`otl_run.cpp`](../../src/otl_core/otl_run.cpp)); segment planning also selects **one** strategy shader per feed block. That is **not** yet full **layer stacking** as OSL documents it. This phase adds a **render-style execution layer** (name TBD: extend **`OTL_Core`**, or a sibling binary **`OTL_ShaderGroup`** / **`OTL_MarketRender`**) so **market** graphs can use **multiple OSL layers per segment** with **explicit connections**, analogous to a minimal renderer’s `ShaderGroupBegin` / `Shader` × N / `ConnectShaders` / `ShaderGroupEnd`.

| Deliverable | Notes |
|-------------|--------|
| **Multi-layer `ShaderGroup`** | Multiple **surface** (or OTL) **layers** per feed segment; **deterministic evaluation order**; **ConnectShaders**-style wiring in manifest or serialized group text. |
| **Manifest / IR** | Extend **Graph IR** / **ExecutionManifest** (or sidecar) with **layer list + connections**; bump **I/O** docs ([OTL_IO_CONTRACTS.md](../../docs/OTL_IO_CONTRACTS.md)) when columns or semantics change. |
| **Signals / sinks** | **Non-closure** outputs per layer (CSV sink) — align with OSL’s distinction between **closure** materials and **concrete** outputs ([§2.7](https://open-shading-language.readthedocs.io/en/main/bigpicture.html#surface-and-volume-shaders-compute-closures)); OTL backtests remain **signal**-oriented. |
| **Compatibility** | **Legacy** single-layer manifests **unchanged** (default path). |
| **Cross-asset portfolio** | **Optional follow-on:** **aligned** timestamp dispatch so a **portfolio** stage can consume **same-bar** outputs from multiple assets — see **Phase 5**; may remain **host** until alignment is solid. |

**Code touchpoints (planned):** `src/otl_core/otl_run.cpp`, `ShadingSystem` group API, `marketlab/graph/`, [OTL_IMPLEMENTATION_STATUS.md](../../docs/OTL_IMPLEMENTATION_STATUS.md).

**Exit (MVP met):** [minimal_stack_manifest.json](../testdata/minimal_stack_manifest.json) with **two** OSL layers (`stk_a` → `stk_b`) runs under **`OTL_Core`**; consecutive layers connect **`out` → `cin`** (layers **1…N−1** must declare `vector cin`). **Still open:** manifest-declared **custom** port names, **>2** layers under CI, automated **ctest** for stack fixture.

---

### Phase 4 — Interactive node editor (Blender-like UX)

**Goal:** Replace **form-only** editing for **wiring** with a **canvas** ([Blender node UX](https://docs.blender.org/manual/en/latest/interface/controls/nodes/index.html): add, search, connect, select, pan/zoom).

| Deliverable | Notes |
|-------------|--------|
| **Pick a graph library** | e.g. React Flow, litegraph.js, Rete — criteria: **TS**, **performance**, **custom nodes**, **license**. |
| **Canvas ↔ Graph IR** | Two-way binding; dirty state. |
| **Add menu / search** | Node palette by **type registry**. |
| **Minimap / frames** (optional) | USD/Gaffer-style **backdrop** frames later. |

**Code touchpoints:** `marketlab/ui/`, possibly small **Rust** commands for heavy file I/O.

**Exit:** User can **build** the Phase 3 example **entirely** in the UI **without** raw JSON.

---

### Phase 5 — Risk & portfolio as graph nodes

**Goal:** **[GRAPH_SIGNAL_VISION](./GRAPH_SIGNAL_VISION.md)** — **same socket model**; **Python** (or future native) **kernels**.

| Deliverable | Notes |
|-------------|--------|
| **Node definitions** | e.g. exposure, simple concentration — **outputs** are **signals** or **tables**. |
| **Orchestrator** | Order **after** strategy signals **or** **fold** book externally — **document** semantics. |
| **Tests** | Golden **small** portfolio fixtures. |

**Exit:** Demo graph: **feeds → align → OTL signals → risk node → CSV / viewer**.

---

### Phase 6 — Visualization & analytics nodes

**Goal:** **Viewer / file output** nodes; **stats** **outside OSO** but **on-graph**.

| Deliverable | Notes |
|-------------|--------|
| **Chart / table preview** | In Tauri **webview** or export **PNG/SVG**. |
| **Export** | **CSV** first; Parquet / **notebook** bridge optional later. |
| **Run comparison** | Diff two signal runs ([LOOKDEV_WORKFLOW](./LOOKDEV_WORKFLOW.md) “diff” backlog). |

**Exit:** **No Jupyter required** for a **minimal** visual **QC** loop.

---

### Phase 7 — Deeper VFX alignment (optional / parallel)

**Goal:** Optional **interchange** and **pro** workflows.

| Track | Examples |
|-------|----------|
| **USD or glTF export** | **Strategy graph** or **scene** for **pipeline** tools — **not** blocking Phases 1–6. |
| **OCIO-style** “color” for **PnL displays** | Only if product needs **consistent** visual **scales**. |
| **Instancing / variants** | Multiple **parameter sets** over **same** topology (USD **variant** analog). |

---

## 4. Parallel workstreams (who can work what)

| Stream | Owner skill | Phases |
|--------|-------------|--------|
| **OTL / C++** | Core | 0, 1 (manifest mapping), 3 (host hooks as needed), **3.5 (shader group execution layer)** |
| **Python graph + runners** | MarketLab package | 1, 2, 3, 5 |
| **Tauri UI** | Front end | 0, 4, 6 |
| **Docs** | Everyone | Every phase |

---

## 5. Review cadence

- **Quarterly:** Re-read **GRAPH_SIGNAL_VISION**, **[OTL_IO_REQUIREMENTS.md](../../docs/OTL_IO_REQUIREMENTS.md)**, and this roadmap; **check off** exit criteria; **adjust** phase boundaries if IR slipped.
- **Per PR:** Update **LOOKDEV_WORKFLOW** backlog checkboxes when a deliverable lands.

---

## 6. Summary order of operations

1. **IR + registry + manifest compiler** (Phase 1)  
2. **Data readers + types** (Phase 2)  
3. **Transforms + orchestrator** (Phase 3)  
4. **Shader group execution layer** (Phase 3.5) — OSL-aligned **layers + connections** in OTL  
5. **Canvas editor** (Phase 4)  
6. **Risk/portfolio nodes** (Phase 5)  
7. **Viz/analytics nodes** (Phase 6)  
8. **USD / advanced** (Phase 7) as needed  

This order **de-risks** the expensive **UI** work by locking **data and execution** meaning first — the same discipline as shipping **USD schemas** before **full Hydra** viewers, or **OSL** shaders before **full pipeline** integration.
