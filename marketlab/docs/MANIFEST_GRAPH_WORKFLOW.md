# Manifest graph workflow (Gaffer / Blender parity)

MarketLab’s **execution manifest** is JSON consumed by `otl::ManifestLoader` (see [OTL_INTEGRATION.md](./OTL_INTEGRATION.md)). The **graph** view is a read-only summary of `execution_order`, `data_sources`, `nodes`, `getattribute_bindings`, and `probe_targets`. Editing happens in the **Parameters** shelf.

---

## How reference tools do it

| Aspect | **Gaffer** | **Blender** (Geometry / Shader nodes) |
|--------|------------|----------------------------------------|
| **Add a node** | **Tab** opens a searchable node menu at cursor; drag from **browser** | **Shift+A** add menu; **search** in the editor |
| **Connect** | Drag **output port** → **input port** (noodles) | Same |
| **Data flow** | Explicit wires + **Context** (scene/time) | Explicit sockets + implicit object context |
| **Parameters** | **Node Editor** / **Scene** inspector for selection | **N** panel / sidebar |

Both tools assume **typed ports** and **persistent graph state** in the host file.

---

## OTL manifest reality (today)

OTL’s JSON is **not** a full port graph in the Blender sense:

- **Run order** is a **linear** `execution_order` (plus optional edges from bindings).
- **Feeds** are **`data_sources`**: map **node id → CSV path** (ids must match what you reference in `execution_order` and bindings).
- **Shader** nodes live in **`nodes[]`** with `osl_file` (path relative to the manifest file is ideal).
- **Streams** into `getattribute()` use **`node__socket`**-shaped ids in **`getattribute_bindings`** and/or **shader `params` values** (see `otl_run.cpp`).

So the best **MarketLab** workflow is a **hybrid**:

1. **Blender-style “Add”** for *intent* (new feed, new shader) — fast, keyboard-friendly later.
2. **Gaffer-style “linear network”** — show **execution order** as the backbone and edit it with **move up/down** (until a real port graph exists).
3. **Inspector-first parameters** — strategy metadata, feed paths, shader `params` (stream bindings), matching Gaffer’s parameter panel.

---

## Recommended UI flow (desktop)

1. **New manifest…** — pick save path; creates a minimal valid manifest (`strategy_name`, `version`, empty collections).
2. **Edit strategy name / version** in the Parameters shelf (no selection).
3. **Add feed** — choose CSV via file dialog; assigns a **feed id** and prepends it to `execution_order` (feeds usually run before shaders in ordering diagrams).
4. **Add shader** — choose `.osl`; sets `family` / `node_type` / `scope` like the test fixtures; appends id to `execution_order`.
5. **Reorder** execution steps with **↑ / ↓**; **remove** a step or **delete** a node from the manifest lists.
6. **Select a node** in the graph to edit **feed path** or **shader params** (including stream id strings for OTL).
7. **Save manifest** when the shelf shows dirty state.

**Advanced (later):** visual **wires** for `getattribute_bindings`, probes, and validation against OSL `getattribute` names — deferred until the graph widget supports ports.

---

## Related code

- UI: `marketlab/ui/src/main.ts`, `manifestOverviewPanel.ts`, `manifest.ts`
- Loader: `src/otl_bridge/ManifestLoader.cpp`
- Runtime: `src/otl_core/otl_run.cpp` (`bind_stream`, `data_sources`)
