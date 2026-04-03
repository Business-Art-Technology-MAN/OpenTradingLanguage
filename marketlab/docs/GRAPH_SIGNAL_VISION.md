# Product vision: graph-first signals and DCC lookdev

This document anchors **what MarketLab is for**: a **sophisticated authoring environment** that mirrors **VFX look development** — node graphs, typed data flow, and iterative preview — applied to **market models**, **OTL**, and **downstream book-level metrics**. It complements [LOOKDEV_WORKFLOW.md](./LOOKDEV_WORKFLOW.md) (process and backlog) and the current [manifest-driven UI](./MANIFEST_GRAPH_WORKFLOW.md).

---

## Node taxonomy (conceptual)

| Role | DCC / lookdev analogy | MarketLab role |
|------|------------------------|----------------|
| Time-series inputs | Texture / image / file nodes | **Source nodes** — readers for **CSV, Feather, Parquet, FIX**, and other formats; outputs are canonical **ticks / series / tables**. |
| Transform / normalize | Color space, format conversion, separate/combine | **Adapter nodes** — schema, timestamps, symbols, column mapping, type coercion. |
| Synchronize / combine | Mix, math, alignment | **Alignment / aggregate nodes** — resample, join-on-time, calendar rules, multi-feed merge. |
| Strategy output | Shader / material network | **Signal nodes** — OTL/OSL **market shaders** and related strategy layers. |
| Book-level metrics | AOVs, composite passes | **Risk / portfolio nodes** — **same abstraction: another signal**. Exposure, summaries, basket or book views are **downstream stages**, not a separate product tier. |
| Inspection / export | Viewer, file output, compositor write | **Analysis / data nodes** — statistics, plots, file export. May execute **outside** pure OTL bytecode **but remain first-class nodes on the same graph**. |

---

## Principles

1. **One graph** — Authors work in a **single directed graph** (nodes + typed connections). Feeds, transforms, signals, risk/portfolio, and outputs are **one pipeline**, not a “trading graph” plus a disconnected risk tool.

2. **Portfolio and risk are signals** — They are **not** an exception layer. Conceptually they are **signals** (scalars, vectors, or tensors over time or over the book), analogous to **compositing** after **shading** in a DCC: still part of the same **look** and **network**.

3. **Unified node interface** — **Wiring** is the same interaction model throughout: **ports**, **edges**, and **parameters** on nodes (the **target UX** matches DCC node editors; see [Blender’s node controls](https://docs.blender.org/manual/en/latest/interface/controls/nodes/index.html) for interaction depth, and [UI_GAFFER_PARITY.md](./UI_GAFFER_PARITY.md) for layout and chrome).

4. **OTL is an implementation, not the UX boundary** — **OSL / OTL** is the right engine for **some** nodes (e.g. compiled **market shaders**). Other nodes may run in **Python, Rust, or native** services. **Execution backend** is a **per-node** concern; the **graph** is the **user-facing contract**.

5. **Statistics and graphics outside OTL** — For pragmatic reasons, heavy **stats** or **rendered graphics** may **not** run inside **OSO** execution. They still appear as **nodes** (viewers, exporters, bridges to notebooks) **wired to upstream signals** — not as a separate app.

---

## Relationship to today’s manifest

The current **[ExecutionManifest](../src/marketlab/manifest/schema.py)** JSON and [OTL_INTEGRATION](./OTL_INTEGRATION.md) describe an **execution-oriented**, **linear** snapshot (paths, `execution_order`, bindings). The vision here is the **target graph model** toward which schemas, the **desktop UI**, and **runners** should **converge** — including **typed ports**, **richer node families**, and **compilation** to OTL_Core plus auxiliary jobs.

---

## See also

- [ROADMAP_LOOKDEV_PIPELINE.md](./ROADMAP_LOOKDEV_PIPELINE.md) — **phased engineering plan** (IR, data plane, canvas, orchestration)  
- [LOOKDEV_WORKFLOW.md](./LOOKDEV_WORKFLOW.md) — pillars, user workflow, feature backlog  
- [MANIFEST_GRAPH_WORKFLOW.md](./MANIFEST_GRAPH_WORKFLOW.md) — current manifest editing in the Tauri UI  
- [OTL_INTEGRATION.md](./OTL_INTEGRATION.md) — OTL_Core, manifests, CSV contracts  
- [MILESTONE_UI_V1.md](./MILESTONE_UI_V1.md) — UI milestone scope  
