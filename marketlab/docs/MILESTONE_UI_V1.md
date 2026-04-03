# Milestone: UI v1 — Tauri shell + Gaffer parity baseline

**Goal:** Ship a runnable **MarketLab** desktop app (`marketlab/ui/`) with dockable-region layout and **Gaffer-like** dark theme tokens, ready to wire `OTL_Core` and the manifest editor.

**Docs:** [UI_GAFFER_PARITY.md](./UI_GAFFER_PARITY.md), [SECURITY_AND_LOCALITY.md](./SECURITY_AND_LOCALITY.md), [OTL_INTEGRATION.md](./OTL_INTEGRATION.md).

---

## Deliverables

- [x] `npm install` / `npm run tauri dev` documented in [`ui/README.md`](../ui/README.md); app window opens with **panel regions** (graph, parameters, browser, OSL/log).
- [x] Central **CSS variables** (`gaffer-theme.css` or successor) — no one-off greys in feature CSS.
- [x] **Placeholder icons** or `tauri icon` pipeline documented for release builds (see [`ui/README.md`](../ui/README.md) — `gen_placeholder_icons.py` + `tauri icon`).
- [x] PRs that touch `marketlab/ui/` use [`.github/PULL_REQUEST_TEMPLATE/marketlab_ui.md`](../../.github/PULL_REQUEST_TEMPLATE/marketlab_ui.md) (or paste §6 checklist from UI_GAFFER_PARITY). *(Template is in-repo; use it when opening PRs.)*

---

## Acceptance (same as UI_GAFFER_PARITY §6)

- [x] Default window layout matches Gaffer’s **panel balance** (graph dominant; parameters and secondary panels visible without feeling “empty” or “web app”). *(Stub layout; graph content still placeholder.)*
- [x] Dark theme matches **contrast and border** quality (no harsh pure black/white).
- [ ] Node graph **nodes and noodles** read as the same family as Gaffer at a screenshot distance. *(Deferred — no graph library yet.)*
- [x] OSL / log panels use **monospace** and density similar to Gaffer’s editors.
- [x] No cloud-only UI affordances (see SECURITY_AND_LOCALITY).

---

## OTL_Core wiring (v1 follow-up — done)

- [x] **Backtest** panel: manifest path + optional `--output-signals` path; **Run backtest** invokes `OTL_Core` via Tauri commands (`otl_core_exe_status`, `run_otl_backtest`). Requires **`OTL_CORE_EXE`** in the environment when launching the app (see [OTL_INTEGRATION.md](./OTL_INTEGRATION.md)).

---

## Out of scope for v1

- Full node graph editor library (React Flow / custom canvas) — can land in v2 once shell is stable.
- Rich manifest editor (form/graph) beyond paths + subprocess — follow-up milestones.
