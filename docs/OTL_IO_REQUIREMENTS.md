# OTL I/O requirements (design discussion)

This document captures **requirements and rationale** for improving **robustness** of data flow between **feeds**, **OTL execution**, **shader outputs**, and **downstream analysis**—complementing the normative field lists in **[OTL_IO_CONTRACTS.md](./OTL_IO_CONTRACTS.md)**. It is meant to guide **contract design** before more layers (data plane, alignment, graph orchestration) harden around fragile assumptions.

**Related:** [OTL_IO_CONTRACTS.md](./OTL_IO_CONTRACTS.md) (current contracts), [OTL_IMPLEMENTATION_STATUS.md](./OTL_IMPLEMENTATION_STATUS.md) (what is implemented), [OTL_LAYERED_IO_ARCHITECTURE_PROMPT.md](./OTL_LAYERED_IO_ARCHITECTURE_PROMPT.md) (layered architecture). MarketLab product context: [marketlab/docs/ROADMAP_LOOKDEV_PIPELINE.md](../marketlab/docs/ROADMAP_LOOKDEV_PIPELINE.md), [marketlab/docs/BACKTESTER_E2E.md](../marketlab/docs/BACKTESTER_E2E.md).

---

## 1. Why this matters now

- **Contract before scale:** Roadmap phases for the data plane (Phase 2), alignment (Phase 3), and analytics assume **stable, named semantics** for ticks, columns, and time. If I/O stays **positional and implicit**, shaders and host tools will keep diverging.
- **Problems compound:** Feed layout, globals binding, signals CSV columns, and analytics inputs (e.g. return series) are separate surfaces today; without explicit **labels** and **validation**, a shader can **run** in OTL yet **fail** in analysis—not because the strategy logic is wrong, but because the **contract** between execution output and analysis input is underspecified.

---

## 2. Current pain points (to address)

### 2.1 Positional vs labeled data

Much of the OTL path relies on **positions** (fixed column order, fixed `TickSample` fields, fixed `out_0`, `out_1`, …) rather than **labels** at every boundary.

**Problems:**

- **Shader authoring:** Harder to reason about inputs and outputs when meaning is implied by slot index rather than a stable name in the manifest.
- **Host integration:** Harder to map “this output” to “this analytics column” or “this binding” without ad hoc conventions.
- **Refactoring:** Changing column order or output width breaks downstream tools silently.

**Direction (requirement):** Prefer **explicit naming** where the stack allows: manifest **bindings**, **documented** CSV headers, **schema/version** bumps when layouts change. OSL remains index-oriented internally in places; the **host contract** should still expose **named** views for tools and analysis.

### 2.2 Shader output vs analysis input

A **simple market shader** may produce signals that **OTL_Core** persists correctly, while **analysis** (e.g. wealth curve, Sharpe, drawdown) expects a **specific statistical meaning** for a column (e.g. per-period **simple returns** in a named column such as `return_column` / `out_k`).

**Requirement:** Document and validate **which outputs are suitable for which host steps**. Where possible, **fail fast** with a clear message when a chosen column is missing, non-numeric, or the wrong **units** (e.g. levels vs returns).

### 2.3 Execution time vs analysis time

- **Execution environment:** **One row per step** (per tick in the OTL row loop for a segment) is an appropriate **discrete** model for running shaders and writing the signals CSV.
- **Analysis environment:** Needs **aligned time series** across feeds or segments—**calendar alignment**, **join keys**, and **consistent timestamps**—not only “row index matches.”

**Requirement:** Treat **quantized execution steps** and **analytic alignment** as **different concerns**:

- OTL and the signals CSV remain the **execution artifact**.
- **Alignment**, **resampling**, and **multi-source joins** belong in **host / orchestration** layers (see roadmap Phase 3 and `AlignmentEngine` MVP in [OTL_IMPLEMENTATION_STATUS.md](./OTL_IMPLEMENTATION_STATUS.md)), with **explicit** contracts for what “aligned” means.

Do not assume a single row index in the signals file is sufficient for cross-instrument analytics without a documented **time key** and **alignment policy**.

---

## 3. Design requirements (cross-cutting)

1. **Versioned I/O:** Manifest and/or run metadata should support **schema / IO version** when layouts change ([OTL_LAYERED_IO_ARCHITECTURE_PROMPT.md](./OTL_LAYERED_IO_ARCHITECTURE_PROMPT.md) §3–4).
2. **Named semantics at boundaries:** Where feeds enter OTL and where signals leave OTL for MarketLab, prefer **documented column names** and **manifest-declared bindings** over undocumented positional-only conventions.
3. **Separation of execution vs analytics:** Preserve a clear split: **OTL produces execution-truth signals**; **analysis consumes** data that may require **additional host-side transformation** (alignment, derived returns).
4. **Testability:** Golden tests and small fixtures should assert **named** expectations (headers, column roles), not only row counts.
5. **Scope discipline:** Exchange connectors, databases, and heavy alignment logic remain **out of the OSL JIT path**; they live in **host** layers per the layered I/O prompt.

---

## 4. Responsibility split

| Concern | Primary owner |
|--------|----------------|
| `TickSample` / feed CSV layout, row loop, `CsvTickShaderSink` columns | **OTL** (C++), documented in **OTL_IO_CONTRACTS** |
| Manifest loader, shader search path | **OTL** + **otl_bridge** |
| Named bindings, analytics column choice, post-run CSV interpretation | **MarketLab host** (and docs: **OTL_INTEGRATION**, **BACKTESTER_E2E**) |
| Parquet/FIX/long-term feed adapters | **Deferred** until **CSV-first** feed + signals paths are robust ([ROADMAP](../marketlab/docs/ROADMAP_LOOKDEV_PIPELINE.md) Phase 2); then **Host / Python** first — see **OTL_IMPLEMENTATION_STATUS** |

---

## 5. When to revisit this document

- Before expanding **Phase 2** (canonical feed types) or **Phase 3** (alignment / orchestrator).
- Whenever **signals CSV** or **manifest** IO shape changes—update **OTL_IO_CONTRACTS** and this file’s requirements together.

---

## 6. Summary

**Robust I/O** for OTL is not only a C++ implementation task; it requires **explicit contracts** so **shaders**, **execution**, and **analysis** agree on **names**, **units**, and **time semantics**. Discussing and documenting these requirements **early** reduces rework; implementing them may span **OTL** and **MarketLab** in deliberate slices.
