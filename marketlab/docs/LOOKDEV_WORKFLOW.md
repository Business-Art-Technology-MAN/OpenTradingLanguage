# MarketLab “lookdev” workflow (Gaffer-inspired)

This document translates ideas from **look development** in DCC tools (iterative material/shader authoring against a scene and renderer) into **MarketLab**: iterative **model** and **market shader** authoring against **feeds** and **OTL_Core**.

References for mindset and vocabulary: [Gaffer documentation](https://www.gafferhq.org/documentation/) (node graphs, OSL, procedural workflows). MarketLab does not embed Gaffer; it **reuses the interaction pattern**.

For the **target product model** — one graph, **portfolio/risk as signals**, unified node interface, OTL as implementation for some nodes — see **[GRAPH_SIGNAL_VISION.md](./GRAPH_SIGNAL_VISION.md)**.

For a **systematic phased roadmap** (USD/OSL/Blender-inspired sequencing: IR → data → canvas → risk → viz), see **[ROADMAP_LOOKDEV_PIPELINE.md](./ROADMAP_LOOKDEV_PIPELINE.md)**.

---

## 1. Pillars (analogs)

| Lookdev (DCC) | MarketLab |
|---------------|-----------|
| Scene / geometry | **Market scene** — instruments, calendars, alignment (see [OTL_IO_CONTRACTS.md](../../docs/OTL_IO_CONTRACTS.md) in parent repo). |
| Shader / material network | **Strategy graph** — nodes for data, transforms, OTL shader nodes, probes. |
| Shader code (OSL) | **Market shaders** — `.osl` compiled with project `oslc`; outputs become signals. |
| IPR / render view | **Backtest preview** — run over a window, plot signals vs time, compare runs. |
| Reference beauty pass | **Baseline run** — pinned manifest + data fingerprint for regression. |
| A/B shader variants | **Strategy variants** — duplicate node, swap parameters or OSL path, diff CSV. |

---

## 2. User-facing workflow (target)

1. **Scene setup**  
   - Attach **data feeds** (CSV paths today; future bindings for Parquet/API).  
   - Set **alignment** when multiple series are used (see `AlignmentEngine` / layered I/O docs).

2. **Graph authoring**  
   - Add **provider** and **shader** nodes; wire **getattribute**-style bindings in the manifest.  
   - Edit **parameters** on nodes (exposed as OSL `params` / host metadata).

3. **Shader editing**  
   - Open **code** for a shader node (`.osl`); compile on save or on demand.  
   - Surface **diagnostics** (compiler errors) inline, like a DCC script editor.

4. **Interactive backtest**  
   - **Run** → invoke `OTL_Core` with current manifest and `--output-signals`.  
   - **Inspect** — time series, probes, CSV columns per [OTL_IO_CONTRACTS.md](../../docs/OTL_IO_CONTRACTS.md).

5. **Iteration loop**  
   - Tweak graph or OSL → re-run → compare to last run or to a **saved baseline**.  
   - Optional: tag runs with git SHA and manifest hash (see `IRunRecorder` / future UI).

6. **Publish**  
   - Export **ExecutionManifest JSON** + pinned **data** references + version for CI or headless runs.

---

## 3. Feature backlog (prioritized)

**MVP**

- [ ] Load/save **ExecutionManifest** compatible with C++ `ManifestLoader`.  
- [ ] Configure `OTL_CORE_EXE` and run backtest; capture stdout/stderr and signals path.  
- [ ] Simple **signals** viewer (CSV or in-process DataFrame).

**Next**

- [ ] Node graph UI (canvas) bound to manifest nodes and edges.  
- [ ] **Diff** two signal CSVs or two runs.  
- [ ] **Probe** nodes wired to `probe_targets` for debug logging.

**Later**

- [ ] Non-CSV **data_bindings** when C++ loader and adapters land.  
- [ ] Multi-run **catalog** (manifest hash, data fingerprint, P&L post-process hooks).

---

## 4. Non-goals (for this package)

- Real-time brokerage or live trading UI (out of scope for “lookdev” authoring).  
- Replacing OTL’s LLVM/OSO execution — always delegate to **OTL_Core** for fidelity.

---

## 5. UI and security (desktop)

- **Layout & style:** The MarketLab app should **match Gaffer’s** panel layout and dark “VFX tool” aesthetic (see **[UI_GAFFER_PARITY.md](./UI_GAFFER_PARITY.md)**). The chosen shell is **Tauri**.
- **Confidentiality:** Model and strategy work is **local-first** by default; avoid cloud dependencies and accidental telemetry (see **[SECURITY_AND_LOCALITY.md](./SECURITY_AND_LOCALITY.md)**).
