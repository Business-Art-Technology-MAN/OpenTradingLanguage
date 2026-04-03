# UI: Gaffer layout and visual parity (Tauri)

MarketLab targets **the same layout regions, density, and dark “VFX tool” aesthetic** as [Gaffer](https://www.gafferhq.org/documentation/)—not a generic dashboard. The **desktop shell** is **[Tauri](https://tauri.app/)** (Rust + system webview): responsive, local-first, small footprint versus a full bundled Chromium.

This document is the **visual and structural spec** for the MarketLab front end. Domain content differs (manifests, OTL, backtests), but **panels, docking behavior, and styling** should be indistinguishable from Gaffer at a glance.

---

## 1. Reference implementation

Study the live application and upstream sources:

- **Product & UX:** [Gaffer documentation](https://www.gafferhq.org/documentation/)
- **Source (layout, Qt styles, resources):** [GafferHQ/gaffer](https://github.com/GafferHQ/gaffer) — e.g. `resources/`, `graphics/`, startup configs under `startup/`, UI code under `src/` / `python/`

Implementers should **open Gaffer** side by side with MarketLab** during UI work** and match **panel titles, default split ratios, tab behavior, and node graph chrome** until visually aligned.

---

## 2. Layout parity (regions)

Mirror Gaffer’s **multi-panel, dockable** workspace (names below follow common Gaffer usage; map MarketLab concepts into the same slots):

| Region | Gaffer role | MarketLab content |
|--------|-------------|-------------------|
| **Graph / Network editor** (center, largest) | Node graph | Strategy graph — OTL nodes, wires, frame groups |
| **Node editor / Parameters** (often lower or side) | Parameters for selection | Selected node: manifest fields, `params`, paths |
| **Viewer / Hierarchy / Browser** (side) | Scene hierarchy, image, paths | Data feeds list, run history, file browser for `.osl` / CSV |
| **Script / text** (optional panel or tab) | Python | **OSL editor** for active shader (Monaco or equivalent) |
| **Python / Log / Errors** (bottom or tab) | Scripting, errors | Compile output (`oslc`), `OTL_Core` stderr, probe logs |

**Interaction:** pan/zoom in the graph like Gaffer; **middle-mouse** / **Alt+drag** conventions where applicable; **box select**; **connection dragging** with clear hit targets.

**Menus & toolbar:** File / Edit / Window / Help structure analogous to Gaffer; toolbar icons for **run backtest**, **compile**, **fit graph**—same *class* of placement as Gaffer’s primary actions (not a minimal web navbar).

---

## 3. Visual style parity

Aim for **pixel-level** consistency in:

- **Background and panel chrome** — dark grey hierarchy, subtle borders between splits, no bright “SaaS” white cards.
- **Typography** — monospace for code and log; sans for UI labels; sizes and weights comparable to Gaffer’s Qt defaults.
- **Nodes** — rounded rects, header strip color by node category (feeds vs shaders vs utilities), port alignment and **noodle** curves (bezier wires), selection/hover outlines.
- **Accent** — use Gaffer-like **muted orange/amber** only for highlights and focus (derive exact values from Gaffer stylesheets or screenshots, not arbitrary brand colors).

**Implementation in Tauri:** central **CSS variables** (or a single theme file) that mirror Gaffer’s palette; avoid per-component one-off colors. Prefer **SVG** for icons in the **same stroke weight and size** as Gaffer’s toolbar/graph icons.

---

## 4. Tauri architecture notes

- **Shell:** Tauri 2.x; **no** Node.js runtime in production unless you explicitly add it (keeps binaries lean and startup fast).
- **Front end:** Any framework (React, Vue, Svelte, or vanilla) + **node graph library** that supports custom node chrome (or custom Canvas/WebGL if you need 1:1 wire rendering). Graph editor must stay **60fps** on pan/zoom; offload heavy work to **Web Workers** or the **Rust side** (`OTL_Core` already runs out-of-process).
- **System webview:** Uses OS webview (WebKit2 / WebView2) — good performance for confidential local use without shipping Chromium.

---

## 5. Licensing and assets

[Gaffer](https://github.com/GafferHQ/gaffer) is distributed under **BSD-3-Clause**. Do **not** redistribute Gaffer’s name or logo as if MarketLab were Gaffer. For **icons, SVGs, and stylesheets**:

- Prefer **recreating** visuals with your own assets and CSS variables tuned to match.
- If you **copy** specific files from Gaffer’s repository, **retain copyright notices** and comply with its [LICENSE](https://github.com/GafferHQ/gaffer/blob/main/LICENSE).

MarketLab remains a separate product; **visual parity** is a UX goal, not an endorsement or fork of Gaffer itself.

---

## 6. Acceptance checklist (UI review)

Use this list for **manual UI review**, **Milestone UI v1** ([MILESTONE_UI_V1.md](./MILESTONE_UI_V1.md)), and PRs that change `marketlab/ui/`: copy into the description or use the repo template [`.github/PULL_REQUEST_TEMPLATE/marketlab_ui.md`](../../.github/PULL_REQUEST_TEMPLATE/marketlab_ui.md).

- [ ] Default window layout matches Gaffer’s **panel balance** (graph dominant; parameters and secondary panels visible without feeling “empty” or “web app”).
- [ ] Dark theme matches **contrast and border** quality (no harsh pure black/white).
- [ ] Node graph **nodes and noodles** read as the same family as Gaffer at a screenshot distance.
- [ ] OSL / log panels use **monospace** and density similar to Gaffer’s editors.
- [ ] No cloud-only UI affordances (see [SECURITY_AND_LOCALITY.md](./SECURITY_AND_LOCALITY.md)).
