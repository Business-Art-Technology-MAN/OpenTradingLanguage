import "./styles/gaffer-theme.css";
import type { EditorView } from "@codemirror/view";
import { invoke } from "@tauri-apps/api/core";
import { mountGraphFlowEditor, type GraphEditorMountApi } from "./graphEditorMount";
import {
  addAnalyticsNodeToManifest,
  addFeedToManifest,
  addOutputSinkNodeToManifest,
  addPortfolioNodeToManifest,
  addShaderNodeToManifest,
  buildGraphModel,
  createEmptyManifest,
  isAnalyticsNode,
  isFeedOnlyId,
  isOutputSinkNode,
  isPortfolioNode,
  isShaderParamNode,
  moveExecutionOrder,
  parseManifestJson,
  removeNodeOrFeedFromManifest,
  serializeManifestToJson,
  uniqueNodeId,
  type ParsedManifest,
} from "./manifest";
import {
  mergeOslDefaultsIntoParams,
  parseSurfaceParamsFromOsl,
} from "./oslSurfaceParams";
import {
  renderFeedNodePanel,
  renderManifestOverviewPanel,
} from "./manifestOverviewPanel";
import {
  compileGraphToManifest,
  graphDocumentToJson,
  isGraphIrRoot,
  manifestToGraph,
  parseGraphJson,
} from "./graphIr";
import { runAnalyticsPipeline } from "./analyticsPipeline";
import type { AnalyticsSnapshot } from "./analyticsMetrics";
import {
  getPortfolioWritePayloads,
  getSinkWritePayloads,
  runHostOutputPipeline,
} from "./hostOutputPipeline";
import {
  renderAnalyticsPanel,
  renderOutputSinkPanel,
  renderPortfolioPanel,
  wealthChartSvg,
} from "./hostNodePanels";
import { renderShaderParamPanel } from "./shaderParamsPanel";
import {
  createShaderEditor,
  getShaderText,
  setShaderReadOnly,
  setShaderText,
} from "./shaderEditorCm";

type OtlBacktestResult = {
  exitCode: number;
  stdout: string;
  stderr: string;
};

type SignalsCsvPreview = {
  headers: string[];
  rows: string[][];
  resolvedPath: string;
  truncated: boolean;
};

type OslCompileResult = {
  exitCode: number;
  stdout: string;
  stderr: string;
  osoPath: string;
};

type FeedsToolResult = {
  exitCode: number;
  stdout: string;
  stderr: string;
};

const PREVIEW_MAX_ROWS = 50;

function escapeHtml(s: string): string {
  const d = document.createElement("div");
  d.textContent = s;
  return d.innerHTML;
}

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("#app missing");

app.innerHTML = `
  <header class="ml-menubar" role="menubar">
    <span>File</span><span>Edit</span><span>Window</span><span>Help</span>
    <span style="margin-left:auto;color:var(--ml-accent)">MarketLab</span>
  </header>
  <div class="ml-workspace">
    <aside class="ml-panel ml-side" aria-label="Feeds">
      <div class="ml-panel-header">Feeds</div>
      <div class="ml-panel-body ml-feeds-panel">
        <p id="ml-feeds-python-hint" class="ml-env-hint" hidden></p>
        <section class="ml-feeds-section" aria-label="Yahoo Finance to OTL CSV">
          <div class="ml-feeds-section-title">Yahoo Finance → OTL CSV</div>
          <p class="ml-feeds-microcopy">3-column feed for <code>data_sources</code>. Needs <code>pip install -e ".[feeds]"</code> in <code>marketlab/</code>.</p>
          <div class="ml-field">
            <label for="ml-yf-symbol">Symbol</label>
            <input id="ml-yf-symbol" type="text" spellcheck="false" placeholder="AAPL" />
          </div>
          <div class="ml-field-row ml-feeds-row2">
            <div class="ml-field">
              <label for="ml-yf-interval">Interval</label>
              <input id="ml-yf-interval" type="text" spellcheck="false" placeholder="1d" />
            </div>
            <div class="ml-field">
              <label for="ml-yf-start">Start</label>
              <input id="ml-yf-start" type="text" spellcheck="false" placeholder="2020-01-01" />
            </div>
          </div>
          <div class="ml-field">
            <label for="ml-yf-end">End (optional)</label>
            <input id="ml-yf-end" type="text" spellcheck="false" placeholder="" />
          </div>
          <label class="ml-feeds-check"><input type="checkbox" id="ml-yf-adjust" /> Auto-adjust close</label>
          <button type="button" class="ml-btn ml-btn-compact ml-feeds-primary" id="ml-yf-fetch">Save to file &amp; fetch…</button>
        </section>
        <section class="ml-feeds-section" aria-label="Normalize CSV">
          <div class="ml-feeds-section-title">Normalize OHLCV CSV</div>
          <p class="ml-feeds-microcopy">Map Date / Close / Volume → OTL 3-column.</p>
          <div class="ml-field-row">
            <input id="ml-norm-in" type="text" readonly placeholder="Input CSV…" class="ml-feeds-path" />
            <button type="button" class="ml-btn ml-btn-compact" id="ml-norm-pick-in">Browse…</button>
          </div>
          <div class="ml-field-row">
            <input id="ml-norm-out" type="text" readonly placeholder="Output OTL CSV…" class="ml-feeds-path" />
            <button type="button" class="ml-btn ml-btn-compact" id="ml-norm-pick-out">Save as…</button>
          </div>
          <div class="ml-field-row ml-feeds-row2">
            <div class="ml-field">
              <label for="ml-norm-date">Date col</label>
              <input id="ml-norm-date" type="text" spellcheck="false" value="Date" />
            </div>
            <div class="ml-field">
              <label for="ml-norm-price">Price col</label>
              <input id="ml-norm-price" type="text" spellcheck="false" value="Close" />
            </div>
            <div class="ml-field">
              <label for="ml-norm-vol">Volume col</label>
              <input id="ml-norm-vol" type="text" spellcheck="false" value="Volume" />
            </div>
          </div>
          <button type="button" class="ml-btn ml-btn-compact ml-feeds-primary" id="ml-norm-run">Normalize</button>
        </section>
      </div>
    </aside>
    <main class="ml-panel ml-graph" aria-label="Strategy graph and code">
      <div class="ml-workspace-tabbar" role="presentation">
        <div class="ml-workspace-tablist" role="tablist" aria-label="Workspace">
          <button type="button" class="ml-workspace-tab ml-workspace-tab-active" id="ml-workspace-tab-graph" role="tab" aria-selected="true" aria-controls="ml-tab-panel-graph">Graph</button>
          <button type="button" class="ml-workspace-tab" id="ml-workspace-tab-osl" role="tab" aria-selected="false" aria-controls="ml-tab-panel-osl">OSL / OTL</button>
        </div>
      </div>
      <div class="ml-panel-body ml-graph-body">
        <div class="ml-workspace-tab-panels">
          <div id="ml-tab-panel-graph" class="ml-workspace-tab-panel" role="tabpanel" aria-labelledby="ml-workspace-tab-graph">
            <div class="ml-graph-top">
              <div id="ml-manifest-summary" class="ml-manifest-summary" hidden>
                <div class="ml-manifest-summary-row">
                  <span id="ml-manifest-strategy" class="ml-manifest-summary-name"></span>
                  <span id="ml-manifest-version" class="ml-manifest-summary-ver"></span>
                </div>
                <ul id="ml-manifest-warnings" class="ml-manifest-warnings" hidden></ul>
              </div>
              <div id="ml-graph-network" class="ml-graph-network" aria-label="Strategy execution graph"></div>
              <p id="ml-graph-network-hint" class="ml-placeholder ml-graph-network-hint">Paste a manifest path or browse; the node network appears here.</p>
            </div>
          </div>
          <div id="ml-tab-panel-osl" class="ml-workspace-tab-panel" role="tabpanel" aria-labelledby="ml-workspace-tab-osl" hidden>
            <div class="ml-shader-section">
              <div class="ml-shader-toolbar">
                <label class="ml-shader-label" for="ml-shader-path">OSL / OTL source</label>
                <div class="ml-shader-tabs-row">
                  <div id="ml-shader-tabs" class="ml-shader-tabs" role="tablist" aria-label="Open shaders"></div>
                  <button type="button" class="ml-btn ml-btn-compact" id="ml-shader-tab-new" title="New shader tab">+</button>
                </div>
                <div class="ml-field-row">
                  <input id="ml-shader-path" type="text" spellcheck="false" placeholder="/path/to/shader.osl" />
                  <button type="button" class="ml-btn ml-btn-compact" id="ml-pick-shader" title="Open .osl or .otl">Browse…</button>
                  <button type="button" class="ml-btn ml-btn-compact" id="ml-shader-reload" title="Reload from disk">Reload</button>
                  <button type="button" class="ml-btn ml-btn-compact" id="ml-shader-save" title="Save (Ctrl+S)">Save</button>
                </div>
                <span id="ml-shader-dirty" class="ml-shader-dirty" hidden>Unsaved changes</span>
              </div>
              <div id="ml-shader-editor-root" class="ml-cm-root" aria-label="OSL / OTL source editor"></div>
            </div>
          </div>
        </div>
        <aside class="ml-log-dock" aria-label="OTL_Core log output">
          <div class="ml-log-dock-header">OTL / Log</div>
          <pre class="ml-log" id="ml-log"></pre>
        </aside>
      </div>
    </main>
    <aside class="ml-panel ml-side ml-side-shelves" aria-label="Backtest and parameters">
      <div class="ml-panel-header">Run</div>
      <div class="ml-panel-body ml-shelf-stack">
        <section class="ml-shelf" data-shelf="backtest">
          <button type="button" class="ml-shelf-toggle" id="ml-shelf-toggle-backtest" aria-expanded="true" aria-controls="ml-shelf-backtest">
            <span class="ml-shelf-toggle-label">Backtest</span>
            <span class="ml-shelf-chevron" aria-hidden="true">▼</span>
          </button>
          <div id="ml-shelf-backtest" class="ml-shelf-content">
            <div class="ml-env-hint" id="ml-otl-exe-hint"></div>
            <div class="ml-toolbar">
              <div class="ml-field">
                <label for="ml-manifest">Manifest JSON</label>
                <div class="ml-field-row">
                  <input id="ml-manifest" type="text" spellcheck="false" placeholder="/absolute/path/to/minimal_manifest.json" />
                  <button type="button" class="ml-btn ml-btn-compact" id="ml-pick-manifest" title="Choose manifest or Graph IR JSON">Browse…</button>
                  <button type="button" class="ml-btn ml-btn-compact" id="ml-new-manifest" title="Create a new manifest JSON on disk">New…</button>
                  <button type="button" class="ml-btn ml-btn-compact" id="ml-export-graph" title="Save current strategy as Graph IR v1 JSON">
                    Export graph…
                  </button>
                </div>
              </div>
              <div class="ml-field">
                <label for="ml-output">Output signals CSV (optional)</label>
                <div class="ml-field-row">
                  <input id="ml-output" type="text" spellcheck="false" placeholder="/tmp/signals.csv or tmp_signals.csv" />
                  <button type="button" class="ml-btn ml-btn-compact" id="ml-pick-output" title="Choose where to write signals CSV">Save as…</button>
                </div>
              </div>
              <div class="ml-field" style="flex:0 0 auto;align-self:flex-end">
                <label>&nbsp;</label>
                <button type="button" class="ml-btn ml-btn-primary" id="ml-run">Run backtest</button>
              </div>
            </div>
            <p class="ml-placeholder" id="ml-browser-hint" style="display:none">
              Open with <code>npm run tauri dev</code> to run OTL_Core from the desktop shell.
            </p>
          </div>
        </section>
        <section class="ml-shelf" data-shelf="params">
          <button type="button" class="ml-shelf-toggle" id="ml-shelf-toggle-params" aria-expanded="true" aria-controls="ml-shelf-params">
            <span class="ml-shelf-toggle-label">Parameters</span>
            <span class="ml-shelf-chevron" aria-hidden="true">▼</span>
          </button>
          <div id="ml-shelf-params" class="ml-shelf-content ml-param-shelf-inner">
            <p class="ml-placeholder ml-param-intro" id="ml-param-intro">Shader node parameters from the manifest — no OSL editing required. Select a node in the graph, or clear selection to edit strategy / execution order.</p>
            <div id="ml-param-panel" class="ml-param-panel"></div>
          </div>
        </section>
      </div>
    </aside>
  </div>
  <section class="ml-signals-panel ml-panel" aria-label="Signals">
    <div class="ml-panel-header ml-signals-header">
      <span>Signals preview</span>
      <button type="button" class="ml-btn" id="ml-signals-refresh" title="Reload CSV using paths above">Refresh</button>
      <span class="ml-signals-meta" id="ml-signals-meta"></span>
    </div>
    <div class="ml-panel-body">
      <p id="ml-signals-empty" class="ml-placeholder">
        Run a backtest with an output CSV path; the first ${PREVIEW_MAX_ROWS} data rows appear here after success.
      </p>
      <div id="ml-signals-scroll" class="ml-signals-scroll ml-table-wrap" style="display:none">
        <table class="ml-table" id="ml-signals-table"></table>
        <div id="ml-signals-equity-wrap" class="ml-signals-equity-wrap" style="display:none" aria-label="Equity from signals CSV">
          <div id="ml-signals-equity-caption" class="ml-signals-equity-caption"></div>
          <div id="ml-signals-equity-chart" class="ml-analytics-chart-wrap"></div>
        </div>
      </div>
    </div>
  </section>
`;

const logEl = document.querySelector<HTMLPreElement>("#ml-log")!;
const manifestInput = document.querySelector<HTMLInputElement>("#ml-manifest")!;
const graphNetworkEl = document.querySelector<HTMLDivElement>("#ml-graph-network")!;
const graphHintEl = document.querySelector<HTMLParagraphElement>("#ml-graph-network-hint")!;

let graphEditorApi: GraphEditorMountApi | null = null;

function ensureGraphEditorMount(): void {
  if (graphEditorApi) return;
  graphEditorApi = mountGraphFlowEditor(graphNetworkEl, {
    onGraphChange: (m) => {
      manifestWorkingCopy = m;
      manifestParamsDirty = true;
      manifestStrategyEl.textContent = m.strategyName.trim() || "(unnamed strategy)";
      const ver = m.version.trim();
      manifestVersionEl.textContent = ver ? `v${ver}` : "";
      renderParamPanel();
      updateManifestSaveButton();
    },
    onShaderParamChange: (nodeId, key, value) => {
      if (!manifestWorkingCopy) return;
      const n = manifestWorkingCopy.nodes.find((x) => x.id === nodeId);
      if (!n) return;
      n.params[key] = value;
      manifestParamsDirty = true;
      redrawGraphWithSelection();
      if (selectedGraphNodeId === nodeId) renderParamPanel();
      updateManifestSaveButton();
    },
    onNodeSelect: (id) => {
      shaderParamOslOrder = null;
      selectedGraphNodeId = id;
      renderParamPanel();
    },
    getMeta: () => ({
      strategyName: manifestWorkingCopy?.strategyName ?? "untitled_strategy",
      version: manifestWorkingCopy?.version ?? "1",
      getattributeBindings: manifestWorkingCopy?.getattributeBindings ?? [],
      probeTargets: manifestWorkingCopy?.probeTargets ?? [],
    }),
    getUniqueFeedId: () =>
      manifestWorkingCopy
        ? uniqueNodeId(manifestWorkingCopy, "feed")
        : `feed_${Date.now().toString(36)}`,
    getUniqueShaderId: () =>
      manifestWorkingCopy
        ? uniqueNodeId(manifestWorkingCopy, "sh")
        : `sh_${Date.now().toString(36)}`,
    getUniquePortfolioId: () =>
      manifestWorkingCopy
        ? uniqueNodeId(manifestWorkingCopy, "pf")
        : `pf_${Date.now().toString(36)}`,
    getUniqueOutputId: () =>
      manifestWorkingCopy
        ? uniqueNodeId(manifestWorkingCopy, "out")
        : `out_${Date.now().toString(36)}`,
    getUniqueAnalyticsId: () =>
      manifestWorkingCopy
        ? uniqueNodeId(manifestWorkingCopy, "viz")
        : `viz_${Date.now().toString(36)}`,
  });
}
const manifestSummaryEl = document.querySelector<HTMLDivElement>("#ml-manifest-summary")!;
const manifestStrategyEl = document.querySelector<HTMLSpanElement>("#ml-manifest-strategy")!;
const manifestVersionEl = document.querySelector<HTMLSpanElement>("#ml-manifest-version")!;
const manifestWarningsEl = document.querySelector<HTMLUListElement>("#ml-manifest-warnings")!;
const paramPanelEl = document.querySelector<HTMLDivElement>("#ml-param-panel")!;
const paramIntroEl = document.querySelector<HTMLParagraphElement>("#ml-param-intro")!;

let manifestWorkingCopy: ParsedManifest | null = null;
let selectedGraphNodeId: string | null = null;
let manifestParamsDirty = false;
/** Last Run: analytics node id → snapshot (wealth + metrics). */
let lastAnalyticsByNodeId = new Map<string, AnalyticsSnapshot>();
/** OSL declaration order for param rows after last "Discover from OSL". */
let shaderParamOslOrder: string[] | null = null;
const outputInput = document.querySelector<HTMLInputElement>("#ml-output")!;
const runBtn = document.querySelector<HTMLButtonElement>("#ml-run")!;
const otlHint = document.querySelector<HTMLDivElement>("#ml-otl-exe-hint")!;
const browserHint = document.querySelector<HTMLParagraphElement>("#ml-browser-hint")!;
const signalsEmpty = document.querySelector<HTMLParagraphElement>("#ml-signals-empty")!;
const signalsScroll = document.querySelector<HTMLDivElement>("#ml-signals-scroll")!;
const signalsTable = document.querySelector<HTMLTableElement>("#ml-signals-table")!;
const signalsEquityWrap = document.querySelector<HTMLDivElement>("#ml-signals-equity-wrap")!;
const signalsEquityCaption = document.querySelector<HTMLDivElement>("#ml-signals-equity-caption")!;
const signalsEquityChart = document.querySelector<HTMLDivElement>("#ml-signals-equity-chart")!;
const signalsMeta = document.querySelector<HTMLSpanElement>("#ml-signals-meta")!;
const signalsRefresh = document.querySelector<HTMLButtonElement>("#ml-signals-refresh")!;
const pickManifestBtn = document.querySelector<HTMLButtonElement>("#ml-pick-manifest")!;
const newManifestBtn = document.querySelector<HTMLButtonElement>("#ml-new-manifest")!;
const exportGraphBtn = document.querySelector<HTMLButtonElement>("#ml-export-graph")!;
const pickOutputBtn = document.querySelector<HTMLButtonElement>("#ml-pick-output")!;
const shaderPathInput = document.querySelector<HTMLInputElement>("#ml-shader-path")!;
const shaderTabsEl = document.querySelector<HTMLDivElement>("#ml-shader-tabs")!;
const shaderTabNewBtn = document.querySelector<HTMLButtonElement>("#ml-shader-tab-new")!;
const shaderEditorRoot = document.querySelector<HTMLElement>("#ml-shader-editor-root")!;
const pickShaderBtn = document.querySelector<HTMLButtonElement>("#ml-pick-shader")!;
const shaderReloadBtn = document.querySelector<HTMLButtonElement>("#ml-shader-reload")!;
const shaderSaveBtn = document.querySelector<HTMLButtonElement>("#ml-shader-save")!;
const shaderDirtyEl = document.querySelector<HTMLSpanElement>("#ml-shader-dirty")!;

type ShaderTab = {
  id: string;
  path: string;
  content: string;
  lastSaved: string;
};

const shaderTabs: ShaderTab[] = [];
let activeTabId = "";
let shaderTabSeq = 0;

function newShaderTabId(): string {
  shaderTabSeq += 1;
  return `t-${shaderTabSeq}`;
}

function tabById(id: string): ShaderTab | undefined {
  return shaderTabs.find((t) => t.id === id);
}

function activeTab(): ShaderTab | undefined {
  return tabById(activeTabId);
}

function ensureOneShaderTab(): void {
  if (shaderTabs.length > 0) return;
  const id = newShaderTabId();
  shaderTabs.push({ id, path: "", content: "", lastSaved: "" });
  activeTabId = id;
}

function setShaderDirty(dirty: boolean): void {
  shaderDirtyEl.hidden = !dirty;
  shaderDirtyEl.textContent = dirty ? "Unsaved changes" : "";
}

let shaderControlsEnabled = true;

let shaderEditorView!: EditorView;

function syncActiveTabFromEditor(): void {
  const tab = activeTab();
  if (!tab) return;
  tab.content = getShaderText(shaderEditorView);
}

function refreshShaderDirtyUI(): void {
  const tab = activeTab();
  if (!tab) return;
  setShaderDirty(tab.content !== tab.lastSaved);
  renderShaderTabBar();
}

function tabDisplayLabel(t: ShaderTab): string {
  const p = t.path.trim();
  if (!p) return "Untitled";
  const norm = p.replace(/\\/g, "/");
  const slash = norm.lastIndexOf("/");
  return slash >= 0 ? norm.slice(slash + 1) : norm;
}

function renderShaderTabBar(): void {
  const parts: string[] = [];
  for (const t of shaderTabs) {
    const isActive = t.id === activeTabId;
    const dirty = t.content !== t.lastSaved;
    const label = tabDisplayLabel(t);
    const safeLabel = escapeHtml(label);
    const dirtyMark = dirty ? " *" : "";
    const tip = escapeHtml(t.path.trim() || label);
    const dis = shaderControlsEnabled ? "" : " disabled";
    parts.push(
      `<button type="button" role="tab"${dis} class="ml-shader-tab${isActive ? " ml-shader-tab-active" : ""}" data-tab-id="${escapeHtml(t.id)}" aria-selected="${isActive}" title="${tip}">` +
        `<span class="ml-shader-tab-label">${safeLabel}${dirtyMark}</span>` +
        `<span class="ml-shader-tab-close" data-close-tab="${escapeHtml(t.id)}" title="Close tab" role="presentation">×</span>` +
        `</button>`,
    );
  }
  shaderTabsEl.innerHTML = parts.join("");
}

function loadActiveTabIntoEditor(): void {
  const tab = activeTab();
  if (!tab) return;
  shaderPathInput.value = tab.path;
  setShaderText(shaderEditorView, tab.content);
  refreshShaderDirtyUI();
}

function selectShaderTab(id: string): void {
  if (id === activeTabId) return;
  syncActiveTabFromEditor();
  activeTabId = id;
  loadActiveTabIntoEditor();
}

function closeShaderTab(id: string): void {
  if (shaderTabs.length === 1) {
    syncActiveTabFromEditor();
    const only = shaderTabs[0]!;
    only.path = "";
    only.content = "";
    only.lastSaved = "";
    activeTabId = only.id;
    loadActiveTabIntoEditor();
    return;
  }
  const idx = shaderTabs.findIndex((t) => t.id === id);
  if (idx < 0) return;
  syncActiveTabFromEditor();
  shaderTabs.splice(idx, 1);
  if (activeTabId === id) {
    const next = shaderTabs[Math.max(0, idx - 1)] ?? shaderTabs[0];
    activeTabId = next!.id;
  }
  loadActiveTabIntoEditor();
}

function addShaderTab(): void {
  syncActiveTabFromEditor();
  const id = newShaderTabId();
  shaderTabs.push({ id, path: "", content: "", lastSaved: "" });
  activeTabId = id;
  loadActiveTabIntoEditor();
}

function dialogPickResultPath(
  result: string | string[] | null,
): string | null {
  if (result == null) return null;
  if (typeof result === "string") return result;
  if (Array.isArray(result) && result.length > 0) return result[0] ?? null;
  return null;
}

async function browseManifest(): Promise<void> {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const f = await open({
    title: "Choose execution manifest or Graph IR JSON",
    multiple: false,
    directory: false,
    filters: [{ name: "JSON", extensions: ["json"] }],
  });
  const path = dialogPickResultPath(f);
  if (path) {
    manifestInput.value = path;
    savePersistedPaths();
    await refreshManifestGraph();
  }
}

async function browseOutputCsv(): Promise<void> {
  const { save } = await import("@tauri-apps/plugin-dialog");
  const defaultPath = outputInput.value.trim() || "signals.csv";
  const p = await save({
    title: "Save signals CSV as",
    filters: [{ name: "CSV", extensions: ["csv"] }],
    defaultPath,
  });
  if (typeof p === "string" && p.length > 0) {
    outputInput.value = p;
    savePersistedPaths();
  }
}

async function reloadShaderFromDisk(): Promise<void> {
  const p = shaderPathInput.value.trim();
  if (!p) {
    setLog(escapeHtml("Set a shader path first (Browse or paste)."), true);
    return;
  }
  try {
    const text = await invoke<string>("read_text_file", { path: p });
    const tab = activeTab();
    if (tab) {
      tab.path = p;
      tab.content = text;
      tab.lastSaved = text;
    }
    setShaderText(shaderEditorView, text);
    shaderPathInput.value = p;
    refreshShaderDirtyUI();
    setLog(escapeHtml(`Loaded: ${p}`), false);
  } catch (e) {
    setLog(escapeHtml(String(e)), true);
  }
}

async function saveShaderToDisk(): Promise<void> {
  const p = shaderPathInput.value.trim();
  if (!p) {
    setLog(escapeHtml("Set a shader path before Save."), true);
    return;
  }
  try {
    const contents = getShaderText(shaderEditorView);
    await invoke("write_text_file", {
      path: p,
      contents,
    });
    const tab = activeTab();
    if (tab) {
      tab.path = p;
      tab.content = contents;
      tab.lastSaved = contents;
    }
    shaderPathInput.value = p;
    refreshShaderDirtyUI();

    const lower = p.toLowerCase();
    if (!lower.endsWith(".osl") && !lower.endsWith(".otl")) {
      setLog(escapeHtml(`Saved: ${p}`), false);
      return;
    }

    try {
      const c = await invoke<OslCompileResult>("compile_osl_shader", {
        oslSourcePath: p,
      });
      const lines: string[] = [
        `Saved: ${p}`,
        `--- oslc (exit ${c.exitCode}) → ${c.osoPath} ---`,
      ];
      if (c.stdout.trim()) lines.push(c.stdout.trimEnd());
      if (c.stderr.trim()) lines.push(c.stderr.trimEnd());
      setLog(lines.map(escapeHtml).join("\n"), c.exitCode !== 0);
    } catch (e) {
      setLog(
        escapeHtml(`Saved: ${p}\n\noslc could not run:\n${String(e)}`),
        true,
      );
    }
  } catch (e) {
    setLog(escapeHtml(String(e)), true);
  }
}

async function browseShader(): Promise<void> {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const f = await open({
    title: "Open OSL / OTL source",
    multiple: false,
    directory: false,
    filters: [
      { name: "OSL / OTL", extensions: ["osl", "otl"] },
      { name: "All files", extensions: ["*"] },
    ],
  });
  const path = dialogPickResultPath(f);
  if (!path) return;
  syncActiveTabFromEditor();
  const tab = activeTab();
  if (tab) tab.path = path;
  shaderPathInput.value = path;
  await reloadShaderFromDisk();
}

ensureOneShaderTab();

shaderEditorView = createShaderEditor(shaderEditorRoot, {
  onDocChanged: () => {
    syncActiveTabFromEditor();
    refreshShaderDirtyUI();
  },
  onSave: () => void saveShaderToDisk(),
});

loadActiveTabIntoEditor();

shaderTabsEl.addEventListener("click", (e) => {
  const target = e.target as HTMLElement;
  const closeEl = target.closest("[data-close-tab]");
  if (closeEl) {
    e.stopPropagation();
    e.preventDefault();
    const id = closeEl.getAttribute("data-close-tab");
    if (id) closeShaderTab(id);
    return;
  }
  const tabBtn = target.closest("[data-tab-id]");
  if (tabBtn) {
    const id = tabBtn.getAttribute("data-tab-id");
    if (id) selectShaderTab(id);
  }
});

shaderTabNewBtn.addEventListener("click", () => {
  addShaderTab();
});

shaderPathInput.addEventListener("input", () => {
  const tab = activeTab();
  if (tab) tab.path = shaderPathInput.value;
  renderShaderTabBar();
});

const WORKSPACE_TAB_KEY = "marketlab.workspaceTab.v1";

function applyWorkspaceTab(which: "graph" | "osl"): void {
  const graphBtn = document.querySelector<HTMLButtonElement>("#ml-workspace-tab-graph");
  const oslBtn = document.querySelector<HTMLButtonElement>("#ml-workspace-tab-osl");
  const graphPanel = document.querySelector<HTMLDivElement>("#ml-tab-panel-graph");
  const oslPanel = document.querySelector<HTMLDivElement>("#ml-tab-panel-osl");
  if (!graphBtn || !oslBtn || !graphPanel || !oslPanel) return;
  const isGraph = which === "graph";
  graphBtn.classList.toggle("ml-workspace-tab-active", isGraph);
  oslBtn.classList.toggle("ml-workspace-tab-active", !isGraph);
  graphBtn.setAttribute("aria-selected", String(isGraph));
  oslBtn.setAttribute("aria-selected", String(!isGraph));
  graphPanel.hidden = !isGraph;
  oslPanel.hidden = isGraph;
  try {
    localStorage.setItem(WORKSPACE_TAB_KEY, which);
  } catch {
    /* ignore */
  }
  if (isGraph) {
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event("resize"));
    });
  }
}

document.querySelector("#ml-workspace-tab-graph")?.addEventListener("click", () => {
  applyWorkspaceTab("graph");
});
document.querySelector("#ml-workspace-tab-osl")?.addEventListener("click", () => {
  applyWorkspaceTab("osl");
});

let initialWorkspaceTab: "graph" | "osl" = "graph";
try {
  if (localStorage.getItem(WORKSPACE_TAB_KEY) === "osl") initialWorkspaceTab = "osl";
} catch {
  /* ignore */
}
applyWorkspaceTab(initialWorkspaceTab);

function setShaderControlsEnabled(on: boolean): void {
  shaderControlsEnabled = on;
  shaderPathInput.disabled = !on;
  shaderEditorRoot.classList.toggle("ml-cm-disabled", !on);
  setShaderReadOnly(shaderEditorView, !on);
  pickShaderBtn.disabled = !on;
  shaderReloadBtn.disabled = !on;
  shaderSaveBtn.disabled = !on;
  shaderTabNewBtn.disabled = !on;
  renderShaderTabBar();
}

function setLog(html: string, warn = false): void {
  logEl.classList.toggle("ml-log-warn", warn);
  logEl.innerHTML = html;
}

function redrawGraphWithSelection(): void {
  if (!isTauriRuntime()) return;
  ensureGraphEditorMount();
  if (!manifestWorkingCopy) {
    graphEditorApi?.syncFromManifest(null, null);
    return;
  }
  graphEditorApi?.syncFromManifest(manifestWorkingCopy, selectedGraphNodeId);
}

async function saveManifestToDisk(): Promise<void> {
  const p = manifestInput.value.trim();
  if (!p || !manifestWorkingCopy) {
    setLog(escapeHtml("Set a manifest path and load a valid manifest first."), true);
    return;
  }
  try {
    const json = serializeManifestToJson(manifestWorkingCopy);
    await invoke("write_text_file", { path: p, contents: json });
    manifestParamsDirty = false;
    setLog(escapeHtml(`Saved manifest: ${p}`), false);
    renderParamPanel();
  } catch (e) {
    setLog(escapeHtml(String(e)), true);
  }
}

async function exportGraphToDisk(): Promise<void> {
  if (!isTauriRuntime() || !manifestWorkingCopy) {
    setLog(escapeHtml("Load a valid manifest first."), true);
    return;
  }
  let doc;
  try {
    doc = manifestToGraph(manifestWorkingCopy);
  } catch (e) {
    setLog(
      escapeHtml(
        `Cannot export Graph IR: ${e instanceof Error ? e.message : String(e)}`,
      ),
      true,
    );
    return;
  }
  const { save } = await import("@tauri-apps/plugin-dialog");
  const base =
    manifestWorkingCopy.strategyName.replace(/[^a-zA-Z0-9_-]/g, "_") || "strategy";
  const p = await save({
    title: "Export Graph IR JSON",
    filters: [{ name: "JSON", extensions: ["json"] }],
    defaultPath: `${base}.graph.json`,
  });
  if (typeof p !== "string" || !p.length) return;
  try {
    const json = graphDocumentToJson(doc);
    await invoke("write_text_file", { path: p, contents: json });
    setLog(escapeHtml(`Exported Graph IR: ${p}`), false);
  } catch (e) {
    setLog(escapeHtml(String(e)), true);
  }
}

function pathRelativeToManifest(
  manifestPath: string,
  targetPath: string,
): string {
  const norm = (s: string) => s.replace(/\\/g, "/");
  const m = norm(manifestPath);
  const dir = m.includes("/") ? m.slice(0, m.lastIndexOf("/")) : "";
  const t = norm(targetPath);
  if (!dir) return t;
  const prefix = dir.endsWith("/") ? dir : `${dir}/`;
  if (t.startsWith(prefix)) {
    const rel = t.slice(prefix.length);
    return rel || ".";
  }
  return t;
}

/** Resolve `relativePath` from manifest directory (for reading osl_file). Browser-only fallback. */
function resolveManifestSiblingPath(
  manifestPath: string,
  relativePath: string,
): string {
  const norm = (s: string) => s.replace(/\\/g, "/");
  const trimmed = relativePath.trim();
  if (!trimmed) return "";
  if (/^[A-Za-z]:[\\/]/.test(trimmed) || trimmed.startsWith("/")) {
    return norm(trimmed);
  }
  const m = norm(manifestPath);
  const dir = m.includes("/") ? m.slice(0, m.lastIndexOf("/")) : "";
  const rel = norm(trimmed).replace(/^\/+/, "");
  if (!dir) return rel;
  return `${dir}/${rel}`;
}

/**
 * Resolve paths next to the manifest file. In Tauri, uses the host (canonical manifest dir);
 * plain string join would resolve relative to the app cwd (e.g. `src-tauri/`), which is wrong.
 */
async function resolveManifestSiblingPathTauri(
  manifestPath: string,
  relativePath: string,
): Promise<string> {
  if (!isTauriRuntime()) {
    return resolveManifestSiblingPath(manifestPath, relativePath);
  }
  return await invoke<string>("resolve_manifest_sibling_path", {
    manifestPath,
    relativePath,
  });
}

async function discoverShaderParamsFromOsl(): Promise<void> {
  if (!isTauriRuntime() || !manifestWorkingCopy || !selectedGraphNodeId) return;
  const n = manifestWorkingCopy.nodes.find((x) => x.id === selectedGraphNodeId);
  if (!n || !isShaderParamNode(n) || !n.oslFile?.trim()) {
    setLog(escapeHtml("Select a shader node with osl_file set."), true);
    return;
  }
  const manPath = manifestInput.value.trim();
  if (!manPath) {
    setLog(
      escapeHtml(
        "Set the manifest path first (used to resolve osl_file relative to the manifest folder).",
      ),
      true,
    );
    return;
  }
  const abs = await resolveManifestSiblingPathTauri(manPath, n.oslFile.trim());
  try {
    const raw = await invoke<string>("read_text_file", { path: abs });
    const discovered = parseSurfaceParamsFromOsl(raw);
    const inputs = discovered.filter((d) => !d.isOutput);
    const { merged, addedKeys } = mergeOslDefaultsIntoParams(n.params, inputs);
    n.params = merged;
    shaderParamOslOrder = inputs.map((d) => d.name);
    manifestParamsDirty = true;
    const msg =
      addedKeys.length > 0
        ? `Discovered ${inputs.length} input parameter(s); added ${addedKeys.length}: ${addedKeys.join(", ")}.`
        : `Found ${inputs.length} input parameter(s); manifest already had entries for each name.`;
    setLog(escapeHtml(`${msg} (${abs})`), false);
    redrawGraphWithSelection();
    renderParamPanel();
    updateManifestSaveButton();
  } catch (e) {
    setLog(
      escapeHtml(
        `Could not read OSL at ${abs}: ${e instanceof Error ? e.message : String(e)}`,
      ),
      true,
    );
  }
}

async function browseFeedCsv(feedId: string): Promise<void> {
  if (!manifestWorkingCopy || !isTauriRuntime()) return;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const f = await open({
    title: "Choose CSV feed",
    filters: [
      { name: "CSV", extensions: ["csv"] },
      { name: "All files", extensions: ["*"] },
    ],
  });
  const abs = dialogPickResultPath(f);
  if (!abs) return;
  const manPath = manifestInput.value.trim();
  const rel = manPath ? pathRelativeToManifest(manPath, abs) : abs;
  manifestWorkingCopy.dataSources[feedId] = rel;
  manifestParamsDirty = true;
  redrawGraphWithSelection();
  renderParamPanel();
}

async function addShaderNodeInteractive(): Promise<void> {
  if (!manifestWorkingCopy || !isTauriRuntime()) return;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const f = await open({
    title: "Choose OSL shader",
    filters: [
      { name: "OSL / OTL", extensions: ["osl", "otl"] },
      { name: "All files", extensions: ["*"] },
    ],
  });
  const abs = dialogPickResultPath(f);
  if (!abs) return;
  const manPath = manifestInput.value.trim();
  const rel = manPath ? pathRelativeToManifest(manPath, abs) : abs;
  const id = uniqueNodeId(manifestWorkingCopy, "sh");
  addShaderNodeToManifest(manifestWorkingCopy, id, rel);
  manifestParamsDirty = true;
  redrawGraphWithSelection();
  renderParamPanel();
}

/** Assign osl_file for the graph-selected shader node (same path rules as Add shader…). */
async function assignShaderPathToSelectedNode(): Promise<void> {
  if (!manifestWorkingCopy || !isTauriRuntime() || !selectedGraphNodeId) return;
  const n = manifestWorkingCopy.nodes.find((x) => x.id === selectedGraphNodeId);
  if (!n) return;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const f = await open({
    title: "Choose OSL shader",
    filters: [
      { name: "OSL / OTL", extensions: ["osl", "otl"] },
      { name: "All files", extensions: ["*"] },
    ],
  });
  const abs = dialogPickResultPath(f);
  if (!abs) return;
  const manPath = manifestInput.value.trim();
  const rel = manPath ? pathRelativeToManifest(manPath, abs) : abs;
  n.oslFile = rel;
  manifestParamsDirty = true;
  redrawGraphWithSelection();
  renderParamPanel();
  updateManifestSaveButton();
}

async function addFeedInteractive(): Promise<void> {
  if (!manifestWorkingCopy || !isTauriRuntime()) return;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const f = await open({
    title: "Choose CSV feed",
    filters: [
      { name: "CSV", extensions: ["csv"] },
      { name: "All files", extensions: ["*"] },
    ],
  });
  const abs = dialogPickResultPath(f);
  if (!abs) return;
  const manPath = manifestInput.value.trim();
  const rel = manPath ? pathRelativeToManifest(manPath, abs) : abs;
  const id = uniqueNodeId(manifestWorkingCopy, "feed");
  addFeedToManifest(manifestWorkingCopy, id, rel);
  manifestParamsDirty = true;
  redrawGraphWithSelection();
  renderParamPanel();
}

function addPortfolioInteractive(): void {
  if (!manifestWorkingCopy) return;
  const id = uniqueNodeId(manifestWorkingCopy, "pf");
  addPortfolioNodeToManifest(manifestWorkingCopy, id);
  manifestParamsDirty = true;
  redrawGraphWithSelection();
  renderParamPanel();
}

function addOutputSinkInteractive(): void {
  if (!manifestWorkingCopy) return;
  const id = uniqueNodeId(manifestWorkingCopy, "out");
  addOutputSinkNodeToManifest(manifestWorkingCopy, id);
  manifestParamsDirty = true;
  redrawGraphWithSelection();
  renderParamPanel();
}

function addAnalyticsInteractive(): void {
  if (!manifestWorkingCopy) return;
  const id = uniqueNodeId(manifestWorkingCopy, "viz");
  addAnalyticsNodeToManifest(manifestWorkingCopy, id);
  manifestParamsDirty = true;
  redrawGraphWithSelection();
  renderParamPanel();
}

async function browseOutputSinkPathForSelected(): Promise<void> {
  if (!manifestWorkingCopy || !selectedGraphNodeId || !isTauriRuntime()) return;
  const n = manifestWorkingCopy.nodes.find((x) => x.id === selectedGraphNodeId);
  if (!n || !isOutputSinkNode(n)) return;
  const { save } = await import("@tauri-apps/plugin-dialog");
  const manPath = manifestInput.value.trim();
  const defaultPath = n.params.file_path?.trim() || "signals/output.csv";
  const p = await save({
    title: "Save output sink file as",
    filters: [{ name: "CSV", extensions: ["csv"] }],
    defaultPath,
  });
  if (typeof p !== "string" || !p.length) return;
  const rel = manPath ? pathRelativeToManifest(manPath, p) : p;
  n.params.file_path = rel;
  manifestParamsDirty = true;
  redrawGraphWithSelection();
  renderParamPanel();
  updateManifestSaveButton();
}

async function persistHostOutputsAfterBacktest(
  manifestPath: string,
  otlCsvPathResolved: string,
): Promise<void> {
  if (!manifestWorkingCopy || !isTauriRuntime() || !otlCsvPathResolved) return;
  const m = manifestWorkingCopy;
  const needsHost = m.nodes.some(
    (n) =>
      n.nodeType === "portfolio" ||
      n.nodeType === "output_sink" ||
      n.nodeType === "analytics",
  );
  if (!needsHost) return;

  let text: string;
  try {
    text = await invoke<string>("read_text_file", { path: otlCsvPathResolved });
  } catch (e) {
    setLog(
      escapeHtml(`Host pipeline: could not read OTL signals CSV: ${String(e)}`),
      true,
    );
    return;
  }

  const { texts, warnings } = runHostOutputPipeline(m, text);
  for (const w of warnings) setLog(escapeHtml(w), true);

  for (const p of getPortfolioWritePayloads(m, texts)) {
    let abs: string;
    try {
      abs = await resolveManifestSiblingPathTauri(manifestPath, p.relativePath);
    } catch (e) {
      setLog(escapeHtml(`Portfolio artifact ${p.relativePath}: ${String(e)}`), true);
      continue;
    }
    try {
      await invoke("write_text_file", { path: abs, contents: p.contents });
    } catch (e) {
      setLog(escapeHtml(`Portfolio artifact ${p.relativePath}: ${String(e)}`), true);
    }
  }
  for (const w of getSinkWritePayloads(m, texts)) {
    let abs: string;
    try {
      abs = await resolveManifestSiblingPathTauri(manifestPath, w.relativePath);
    } catch (e) {
      setLog(escapeHtml(`Output sink ${w.relativePath}: ${String(e)}`), true);
      continue;
    }
    try {
      await invoke("write_text_file", { path: abs, contents: w.contents });
    } catch (e) {
      setLog(escapeHtml(`Output sink ${w.relativePath}: ${String(e)}`), true);
    }
  }

  const { results: analyticsResults, warnings: analyticsWarnings } =
    runAnalyticsPipeline(m, texts);
  lastAnalyticsByNodeId = analyticsResults;
  for (const w of analyticsWarnings) setLog(escapeHtml(w), true);
  renderParamPanel();
}

async function createNewManifestFile(): Promise<void> {
  if (!isTauriRuntime()) return;
  const { save } = await import("@tauri-apps/plugin-dialog");
  const p = await save({
    title: "New manifest JSON",
    filters: [{ name: "JSON", extensions: ["json"] }],
    defaultPath: "untitled_strategy.json",
  });
  if (typeof p !== "string" || !p.length) return;
  const m = createEmptyManifest();
  const json = serializeManifestToJson(m);
  try {
    await invoke("write_text_file", { path: p, contents: json });
    manifestInput.value = p;
    savePersistedPaths();
    await refreshManifestGraph();
    setLog(escapeHtml(`Created manifest: ${p}`), false);
  } catch (e) {
    setLog(escapeHtml(String(e)), true);
  }
}

function updateManifestSaveButton(): void {
  const btn = paramPanelEl.querySelector<HTMLButtonElement>(
    ".ml-param-actions .ml-btn-primary",
  );
  if (!btn) return;
  const canSave =
    manifestInput.value.trim().length > 0 &&
    manifestParamsDirty &&
    manifestWorkingCopy !== null;
  btn.disabled = !canSave;
  btn.textContent = manifestParamsDirty ? "Save manifest *" : "Save manifest";
}

function renderParamPanel(): void {
  const handlers = {
    onOslFileChange: (relativePath: string) => {
      if (!manifestWorkingCopy || !selectedGraphNodeId) return;
      const n = manifestWorkingCopy.nodes.find((x) => x.id === selectedGraphNodeId);
      if (!n) return;
      const t = relativePath.trim();
      n.oslFile = t.length > 0 ? t : undefined;
      manifestParamsDirty = true;
      redrawGraphWithSelection();
      updateManifestSaveButton();
    },
    onBrowseOsl: () => void assignShaderPathToSelectedNode(),
    onValueChange: (key: string, value: string) => {
      if (!manifestWorkingCopy || !selectedGraphNodeId) return;
      const n = manifestWorkingCopy.nodes.find((x) => x.id === selectedGraphNodeId);
      if (!n) return;
      n.params[key] = value;
      manifestParamsDirty = true;
      updateManifestSaveButton();
    },
    onRenameKey: (oldKey: string, newKey: string) => {
      if (!manifestWorkingCopy || !selectedGraphNodeId) return;
      const n = manifestWorkingCopy.nodes.find((x) => x.id === selectedGraphNodeId);
      if (!n || !Object.prototype.hasOwnProperty.call(n.params, oldKey)) return;
      if (newKey === oldKey) return;
      if (n.params[newKey] !== undefined) {
        setLog(escapeHtml(`Parameter name already exists: ${newKey}`), true);
        renderParamPanel();
        return;
      }
      const v = n.params[oldKey]!;
      delete n.params[oldKey];
      n.params[newKey] = v;
      manifestParamsDirty = true;
      renderParamPanel();
    },
    onRemoveKey: (key: string) => {
      if (!manifestWorkingCopy || !selectedGraphNodeId) return;
      const n = manifestWorkingCopy.nodes.find((x) => x.id === selectedGraphNodeId);
      if (!n) return;
      delete n.params[key];
      manifestParamsDirty = true;
      renderParamPanel();
    },
    onAddParam: () => {
      if (!manifestWorkingCopy || !selectedGraphNodeId) return;
      const n = manifestWorkingCopy.nodes.find((x) => x.id === selectedGraphNodeId);
      if (!n) return;
      let k = `param_${Object.keys(n.params).length + 1}`;
      while (n.params[k] !== undefined) k += "_";
      n.params[k] = "0";
      manifestParamsDirty = true;
      renderParamPanel();
    },
    onSaveManifest: () => void saveManifestToDisk(),
    onClearSelection: () => {
      shaderParamOslOrder = null;
      selectedGraphNodeId = null;
      renderParamPanel();
      redrawGraphWithSelection();
    },
    onDiscoverFromOsl: () => void discoverShaderParamsFromOsl(),
  };

  if (!manifestWorkingCopy) {
    paramIntroEl.hidden = false;
    renderShaderParamPanel(paramPanelEl, null, {
      manifestPathSet: manifestInput.value.trim().length > 0,
      dirty: false,
      handlers,
    });
    return;
  }

  if (!selectedGraphNodeId) {
    paramIntroEl.hidden = true;
    renderManifestOverviewPanel(paramPanelEl, manifestWorkingCopy, {
      manifestPathSet: manifestInput.value.trim().length > 0,
      dirty: manifestParamsDirty,
      handlers: {
        onStrategyNameChange: (v) => {
          manifestWorkingCopy!.strategyName = v;
          manifestParamsDirty = true;
          manifestStrategyEl.textContent = v.trim() || "(unnamed strategy)";
          updateManifestSaveButton();
        },
        onVersionChange: (v) => {
          manifestWorkingCopy!.version = v;
          manifestParamsDirty = true;
          const ver = v.trim();
          manifestVersionEl.textContent = ver ? `v${ver}` : "";
          updateManifestSaveButton();
        },
        onAddShaderNode: () => void addShaderNodeInteractive(),
        onAddFeedNode: () => void addFeedInteractive(),
        onAddPortfolioNode: () => {
          addPortfolioInteractive();
          updateManifestSaveButton();
        },
        onAddOutputNode: () => {
          addOutputSinkInteractive();
          updateManifestSaveButton();
        },
        onAddAnalyticsNode: () => {
          addAnalyticsInteractive();
          updateManifestSaveButton();
        },
        onMoveOrder: (index, direction) => {
          moveExecutionOrder(manifestWorkingCopy!, index, direction);
          manifestParamsDirty = true;
          renderParamPanel();
        },
        onRemoveFromOrder: (index) => {
          manifestWorkingCopy!.executionOrder.splice(index, 1);
          manifestParamsDirty = true;
          redrawGraphWithSelection();
          renderParamPanel();
        },
        onDeleteNodeOrFeed: (id) => {
          if (selectedGraphNodeId === id) {
            selectedGraphNodeId = null;
            shaderParamOslOrder = null;
          }
          removeNodeOrFeedFromManifest(manifestWorkingCopy!, id);
          manifestParamsDirty = true;
          redrawGraphWithSelection();
          renderParamPanel();
        },
        onSaveManifest: () => void saveManifestToDisk(),
      },
    });
    updateManifestSaveButton();
    return;
  }

  if (isFeedOnlyId(manifestWorkingCopy, selectedGraphNodeId)) {
    paramIntroEl.hidden = true;
    const fid = selectedGraphNodeId;
    const csvPath = manifestWorkingCopy.dataSources[fid] ?? "";
    renderFeedNodePanel(paramPanelEl, fid, csvPath, {
      manifestPathSet: manifestInput.value.trim().length > 0,
      dirty: manifestParamsDirty,
      handlers: {
        onCsvPathChange: (path) => {
          manifestWorkingCopy!.dataSources[fid] = path;
          manifestParamsDirty = true;
          updateManifestSaveButton();
        },
        onBrowseCsv: () => void browseFeedCsv(fid),
        onSaveManifest: () => void saveManifestToDisk(),
        onClearSelection: () => {
          shaderParamOslOrder = null;
          selectedGraphNodeId = null;
          renderParamPanel();
          redrawGraphWithSelection();
        },
      },
    });
    updateManifestSaveButton();
    return;
  }

  const node = manifestWorkingCopy.nodes.find((n) => n.id === selectedGraphNodeId) ?? null;
  paramIntroEl.hidden = true;

  if (node && isPortfolioNode(node)) {
    renderPortfolioPanel(paramPanelEl, node, {
      manifestPathSet: manifestInput.value.trim().length > 0,
      dirty: manifestParamsDirty,
      handlers: {
        onParamChange: (key, value) => {
          if (!manifestWorkingCopy || !selectedGraphNodeId) return;
          const n = manifestWorkingCopy.nodes.find((x) => x.id === selectedGraphNodeId);
          if (!n) return;
          n.params[key] = value;
          manifestParamsDirty = true;
          updateManifestSaveButton();
        },
        onSaveManifest: () => void saveManifestToDisk(),
        onClearSelection: () => {
          shaderParamOslOrder = null;
          selectedGraphNodeId = null;
          renderParamPanel();
          redrawGraphWithSelection();
        },
      },
    });
    updateManifestSaveButton();
    return;
  }

  if (node && isOutputSinkNode(node)) {
    renderOutputSinkPanel(paramPanelEl, node, {
      manifestPathSet: manifestInput.value.trim().length > 0,
      dirty: manifestParamsDirty,
      browseDisabled: !isTauriRuntime(),
      handlers: {
        onParamChange: (key, value) => {
          if (!manifestWorkingCopy || !selectedGraphNodeId) return;
          const n = manifestWorkingCopy.nodes.find((x) => x.id === selectedGraphNodeId);
          if (!n) return;
          n.params[key] = value;
          manifestParamsDirty = true;
          updateManifestSaveButton();
        },
        onBrowsePath: () => void browseOutputSinkPathForSelected(),
        onSaveManifest: () => void saveManifestToDisk(),
        onClearSelection: () => {
          shaderParamOslOrder = null;
          selectedGraphNodeId = null;
          renderParamPanel();
          redrawGraphWithSelection();
        },
      },
    });
    updateManifestSaveButton();
    return;
  }

  if (node && isAnalyticsNode(node)) {
    renderAnalyticsPanel(paramPanelEl, node, {
      manifestPathSet: manifestInput.value.trim().length > 0,
      dirty: manifestParamsDirty,
      snapshot: lastAnalyticsByNodeId.get(node.id) ?? null,
      handlers: {
        onParamChange: (key, value) => {
          if (!manifestWorkingCopy || !selectedGraphNodeId) return;
          const n = manifestWorkingCopy.nodes.find((x) => x.id === selectedGraphNodeId);
          if (!n) return;
          n.params[key] = value;
          manifestParamsDirty = true;
          updateManifestSaveButton();
        },
        onSaveManifest: () => void saveManifestToDisk(),
        onClearSelection: () => {
          shaderParamOslOrder = null;
          selectedGraphNodeId = null;
          renderParamPanel();
          redrawGraphWithSelection();
        },
      },
    });
    updateManifestSaveButton();
    return;
  }

  renderShaderParamPanel(paramPanelEl, node, {
    manifestPathSet: manifestInput.value.trim().length > 0,
    dirty: manifestParamsDirty,
    handlers,
    keysOrder: shaderParamOslOrder,
    discover:
      node && isShaderParamNode(node)
        ? {
            disabled:
              !isTauriRuntime() ||
              !manifestInput.value.trim() ||
              !node.oslFile?.trim(),
            hint: !isTauriRuntime()
              ? "Desktop app (Tauri) only"
              : !manifestInput.value.trim()
                ? "Set manifest path to resolve osl_file"
                : !node.oslFile?.trim()
                  ? "Set osl_file on this node"
                  : null,
          }
        : undefined,
  });
  updateManifestSaveButton();
}

const PERSIST_KEY = "marketlab.ui.paths.v1";

function loadPersistedPaths(): void {
  try {
    const raw = localStorage.getItem(PERSIST_KEY);
    if (!raw) return;
    const o = JSON.parse(raw) as {
      manifestPath?: string;
      outputCsvPath?: string;
    };
    if (o.manifestPath) manifestInput.value = o.manifestPath;
    if (o.outputCsvPath) outputInput.value = o.outputCsvPath;
  } catch {
    /* ignore */
  }
}

function savePersistedPaths(): void {
  try {
    localStorage.setItem(
      PERSIST_KEY,
      JSON.stringify({
        manifestPath: manifestInput.value.trim(),
        outputCsvPath: outputInput.value.trim(),
      }),
    );
  } catch {
    /* ignore */
  }
}

async function refreshManifestGraph(): Promise<void> {
  graphEditorApi?.syncFromManifest(null, null);
  manifestWorkingCopy = null;
  selectedGraphNodeId = null;
  shaderParamOslOrder = null;
  manifestParamsDirty = false;
  lastAnalyticsByNodeId = new Map();
  manifestSummaryEl.hidden = true;
  manifestWarningsEl.replaceChildren();
  manifestWarningsEl.hidden = true;
  manifestStrategyEl.textContent = "";
  manifestVersionEl.textContent = "";

  const path = manifestInput.value.trim();
  if (!path) {
    graphHintEl.hidden = false;
    graphHintEl.textContent =
      "Paste a manifest path or browse; the node network appears here.";
    renderParamPanel();
    return;
  }

  if (!isTauriRuntime()) {
    graphHintEl.hidden = false;
    graphHintEl.textContent =
      "Open the desktop app (npm run tauri dev) to load and validate the manifest.";
    renderParamPanel();
    return;
  }

  graphHintEl.hidden = true;

  try {
    const text = await invoke<string>("read_text_file", { path });
    let manifest: ParsedManifest;
    let warnings: string[];

    let root: unknown;
    try {
      root = JSON.parse(text) as unknown;
    } catch (e) {
      manifestSummaryEl.hidden = false;
      manifestStrategyEl.textContent = "JSON error";
      manifestWarningsEl.hidden = false;
      const li = document.createElement("li");
      li.className = "ml-manifest-msg ml-manifest-msg-error";
      li.textContent = `Invalid JSON: ${e instanceof Error ? e.message : String(e)}`;
      manifestWarningsEl.appendChild(li);
      graphHintEl.hidden = false;
      graphHintEl.textContent = "Fix JSON and reload.";
      renderParamPanel();
      return;
    }

    if (isGraphIrRoot(root)) {
      const g = parseGraphJson(text);
      if (!g.ok) {
        manifestSummaryEl.hidden = false;
        manifestStrategyEl.textContent = "Graph IR error";
        manifestWarningsEl.hidden = false;
        for (const err of g.errors) {
          const li = document.createElement("li");
          li.className = "ml-manifest-msg ml-manifest-msg-error";
          li.textContent = err;
          manifestWarningsEl.appendChild(li);
        }
        graphHintEl.hidden = false;
        graphHintEl.textContent = "Fix Graph IR JSON and reload.";
        renderParamPanel();
        return;
      }
      try {
        manifest = compileGraphToManifest(g.doc);
      } catch (e) {
        manifestSummaryEl.hidden = false;
        manifestStrategyEl.textContent = "Graph IR compile error";
        manifestWarningsEl.hidden = false;
        const li = document.createElement("li");
        li.className = "ml-manifest-msg ml-manifest-msg-error";
        li.textContent = e instanceof Error ? e.message : String(e);
        manifestWarningsEl.appendChild(li);
        graphHintEl.hidden = false;
        graphHintEl.textContent = "Fix graph nodes / execution_order and reload.";
        renderParamPanel();
        return;
      }
      const check = parseManifestJson(serializeManifestToJson(manifest));
      if (!check.ok) {
        manifestSummaryEl.hidden = false;
        manifestStrategyEl.textContent = "Manifest error";
        manifestWarningsEl.hidden = false;
        for (const err of check.errors) {
          const li = document.createElement("li");
          li.className = "ml-manifest-msg ml-manifest-msg-error";
          li.textContent = err;
          manifestWarningsEl.appendChild(li);
        }
        graphHintEl.hidden = false;
        renderParamPanel();
        return;
      }
      manifest = check.manifest;
      warnings = check.warnings;
    } else {
      const parsed = parseManifestJson(text);
      if (!parsed.ok) {
        manifestSummaryEl.hidden = false;
        manifestStrategyEl.textContent = "Manifest error";
        manifestVersionEl.textContent = "";
        manifestWarningsEl.hidden = false;
        for (const err of parsed.errors) {
          const li = document.createElement("li");
          li.className = "ml-manifest-msg ml-manifest-msg-error";
          li.textContent = err;
          manifestWarningsEl.appendChild(li);
        }
        graphHintEl.hidden = false;
        graphHintEl.textContent = "Fix JSON and reload (change path or tab away and back).";
        renderParamPanel();
        return;
      }
      manifest = parsed.manifest;
      warnings = parsed.warnings;
    }
    manifestWorkingCopy = manifest;
    selectedGraphNodeId = null;
    manifestParamsDirty = false;

    manifestSummaryEl.hidden = false;
    manifestStrategyEl.textContent =
      manifest.strategyName.trim() || "(unnamed strategy)";
    const ver = manifest.version.trim();
    manifestVersionEl.textContent = ver ? `v${ver}` : "";

    if (warnings.length > 0) {
      manifestWarningsEl.hidden = false;
      for (const w of warnings) {
        const li = document.createElement("li");
        li.className = "ml-manifest-msg ml-manifest-msg-warn";
        li.textContent = w;
        manifestWarningsEl.appendChild(li);
      }
    }

    const { nodes } = buildGraphModel(manifest);
    redrawGraphWithSelection();
    if (nodes.length === 0) {
      graphHintEl.hidden = false;
      graphHintEl.textContent = isGraphIrRoot(root)
        ? "Graph IR compiled — no nodes in execution order. Edit the JSON or use Parameters."
        : "No nodes yet — open Parameters (clear graph selection) to add a feed and shader, or edit the JSON.";
    } else {
      graphHintEl.hidden = true;
    }
    renderParamPanel();
  } catch (e) {
    manifestWorkingCopy = null;
    graphHintEl.hidden = false;
    graphHintEl.textContent = `Could not read manifest: ${String(e)}`;
    renderParamPanel();
  }
}

function showSignalsPlaceholder(text: string): void {
  signalsEmpty.textContent = text;
  signalsEmpty.style.display = "block";
  signalsScroll.style.display = "none";
  signalsMeta.textContent = "";
  signalsTable.innerHTML = "";
  signalsEquityWrap.style.display = "none";
  signalsEquityChart.innerHTML = "";
  signalsEquityCaption.textContent = "";
}

/**
 * Plot series for the signals preview: explicit equity columns, or wealth implied from
 * per-period returns in `out_0` (same convention as analytics `return_column`).
 */
function equitySeriesFromSignalsPreview(
  headers: string[],
  rows: string[][],
): { caption: string; values: number[] } | null {
  const lower = headers.map((h) => h.trim().toLowerCase());
  const col = (name: string): number => lower.indexOf(name);

  const parseCol = (idx: number): number[] | null => {
    if (idx < 0) return null;
    const vals: number[] = [];
    for (const r of rows) {
      const cell = (r[idx] ?? "").trim().replace(/,/g, "");
      const v = parseFloat(cell);
      if (!Number.isFinite(v)) return null;
      vals.push(v);
    }
    return vals.length >= 2 ? vals : null;
  };

  let idx = col("cum_pnl");
  if (idx >= 0) {
    const v = parseCol(idx);
    if (v) return { caption: "Cumulative P&L (cum_pnl)", values: v };
  }
  idx = col("wealth");
  if (idx >= 0) {
    const v = parseCol(idx);
    if (v) return { caption: "Wealth index", values: v };
  }
  idx = col("pnl");
  if (idx >= 0) {
    const per = parseCol(idx);
    if (per) {
      let s = 0;
      const cum = per.map((x) => (s += x));
      return { caption: "Cumulative P&L (∑ pnl)", values: cum };
    }
  }
  // Match analyticsMetrics: wealth_t = ∏(1 + r_t) when out_0 holds simple returns.
  idx = col("out_0");
  if (idx >= 0) {
    const per = parseCol(idx);
    if (per && per.length >= 2 && per.every((x) => Number.isFinite(x) && Math.abs(x) < 5)) {
      let w = 1;
      const wealth: number[] = [];
      for (const r of per) {
        w *= 1 + r;
        wealth.push(w);
      }
      return { caption: "Wealth index (from out_0 returns)", values: wealth };
    }
  }
  return null;
}

function renderSignalsPreview(p: SignalsCsvPreview): void {
  if (p.headers.length === 0 && p.rows.length === 0) {
    showSignalsPlaceholder("CSV is empty.");
    signalsMeta.textContent = p.resolvedPath;
    return;
  }

  signalsEmpty.style.display = "none";
  signalsScroll.style.display = "block";
  signalsMeta.textContent = `${p.resolvedPath}${p.truncated ? ` — showing first ${PREVIEW_MAX_ROWS} rows` : ""}`;

  signalsTable.replaceChildren();
  const thead = document.createElement("thead");
  const trh = document.createElement("tr");
  for (const h of p.headers) {
    const th = document.createElement("th");
    th.textContent = h;
    trh.appendChild(th);
  }
  thead.appendChild(trh);

  const tbody = document.createElement("tbody");
  const ncols = p.headers.length;
  for (const row of p.rows) {
    const tr = document.createElement("tr");
    for (let i = 0; i < ncols; i++) {
      const td = document.createElement("td");
      td.textContent = row[i] ?? "";
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
  signalsTable.appendChild(thead);
  signalsTable.appendChild(tbody);

  const eq = equitySeriesFromSignalsPreview(p.headers, p.rows);
  if (eq && eq.values.length >= 2) {
    signalsEquityCaption.textContent = eq.caption;
    signalsEquityChart.innerHTML = wealthChartSvg(eq.values, 320, 120);
    signalsEquityWrap.style.display = "block";
  } else {
    signalsEquityWrap.style.display = "none";
    signalsEquityChart.innerHTML = "";
    signalsEquityCaption.textContent = "";
  }
}

async function loadSignalsPreview(): Promise<void> {
  if (!isTauriRuntime()) return;

  const out = outputInput.value.trim();
  const man = manifestInput.value.trim();
  if (!out || !man) {
    showSignalsPlaceholder(
      "Enter both manifest and output CSV paths, then Run backtest or Refresh.",
    );
    return;
  }

  try {
    const prev = await invoke<SignalsCsvPreview>("read_signals_csv_preview", {
      manifestPath: man,
      outputSignalsPath: out,
      maxRows: PREVIEW_MAX_ROWS,
    });
    renderSignalsPreview(prev);
  } catch (e) {
    showSignalsPlaceholder(`Could not load signals CSV: ${String(e)}`);
  }
}

async function refreshOtlHint(): Promise<void> {
  if (!isTauriRuntime()) {
    otlHint.textContent = "";
    return;
  }
  try {
    const p = await invoke<string>("otl_core_exe_status");
    otlHint.textContent = p
      ? `OTL_CORE_EXE=${p}`
      : "OTL_CORE_EXE is not set — set it before launching MarketLab.";
  } catch (e) {
    otlHint.textContent = String(e);
  }
}

runBtn.addEventListener("click", async () => {
  if (!isTauriRuntime()) {
    setLog(
      escapeHtml("Use: npm run tauri dev\n(Browser-only Vite cannot spawn OTL_Core.)"),
      true,
    );
    return;
  }

  runBtn.disabled = true;
  signalsRefresh.disabled = true;
  pickManifestBtn.disabled = true;
  newManifestBtn.disabled = true;
  exportGraphBtn.disabled = true;
  pickOutputBtn.disabled = true;
  setShaderControlsEnabled(false);
  setLog(escapeHtml("Running OTL_Core…"));

  try {
    const result = await invoke<OtlBacktestResult>("run_otl_backtest", {
      manifestPath: manifestInput.value.trim(),
      outputSignalsPath: outputInput.value.trim() || null,
    });

    const parts: string[] = [];
    parts.push(`exit code: ${result.exitCode}`);
    if (result.stdout) parts.push("--- stdout ---\n" + result.stdout);
    if (result.stderr) parts.push("--- stderr ---\n" + result.stderr);
    setLog(parts.map(escapeHtml).join("\n"), result.exitCode !== 0);

    if (result.exitCode === 0 && outputInput.value.trim()) {
      const manPath = manifestInput.value.trim();
      const outResolved = await resolveManifestSiblingPathTauri(
        manPath,
        outputInput.value.trim(),
      );
      await persistHostOutputsAfterBacktest(manPath, outResolved);
      await loadSignalsPreview();
    } else if (result.exitCode === 0 && !outputInput.value.trim()) {
      showSignalsPlaceholder("Add an output CSV path to preview signals.");
    } else {
      showSignalsPlaceholder("Backtest failed; check OTL / Log below the editor, then retry.");
    }
  } catch (e) {
    setLog(escapeHtml(String(e)), true);
    showSignalsPlaceholder(String(e));
  } finally {
    runBtn.disabled = false;
    signalsRefresh.disabled = false;
    pickManifestBtn.disabled = false;
    newManifestBtn.disabled = false;
    exportGraphBtn.disabled = false;
    pickOutputBtn.disabled = false;
    setShaderControlsEnabled(true);
  }
});

signalsRefresh.addEventListener("click", () => {
  void loadSignalsPreview();
});

pickManifestBtn.addEventListener("click", () => {
  void browseManifest();
});

newManifestBtn.addEventListener("click", () => {
  void createNewManifestFile();
});

exportGraphBtn.addEventListener("click", () => {
  void exportGraphToDisk();
});

pickOutputBtn.addEventListener("click", () => {
  void browseOutputCsv();
});

manifestInput.addEventListener("change", () => {
  savePersistedPaths();
  void refreshManifestGraph();
});
manifestInput.addEventListener("blur", () => {
  savePersistedPaths();
  void refreshManifestGraph();
});
outputInput.addEventListener("change", savePersistedPaths);
outputInput.addEventListener("blur", savePersistedPaths);

pickShaderBtn.addEventListener("click", () => {
  void browseShader();
});

shaderReloadBtn.addEventListener("click", () => {
  void reloadShaderFromDisk();
});

shaderSaveBtn.addEventListener("click", () => {
  void saveShaderToDisk();
});

if (isTauriRuntime()) {
  setShaderControlsEnabled(true);
}

if (!isTauriRuntime()) {
  browserHint.style.display = "block";
  runBtn.disabled = true;
  signalsRefresh.disabled = true;
  pickManifestBtn.disabled = true;
  newManifestBtn.disabled = true;
  exportGraphBtn.disabled = true;
  pickOutputBtn.disabled = true;
  setShaderControlsEnabled(false);
  document
    .querySelectorAll(
      ".ml-feeds-panel input, .ml-feeds-panel button, .ml-feeds-check input",
    )
    .forEach((el) => {
      (el as HTMLInputElement | HTMLButtonElement).disabled = true;
    });
  setLog(
    escapeHtml("Browser preview — use `npm run tauri dev` for OTL_Core integration."),
    true,
  );
  showSignalsPlaceholder("Signals preview needs the Tauri desktop app.");
} else {
  void refreshOtlHint();
  ensureGraphEditorMount();
}

function initFeedsPanel(): void {
  const hintEl = document.querySelector<HTMLParagraphElement>("#ml-feeds-python-hint");
  const yfFetch = document.querySelector<HTMLButtonElement>("#ml-yf-fetch");
  const normRun = document.querySelector<HTMLButtonElement>("#ml-norm-run");
  const normPickIn = document.querySelector<HTMLButtonElement>("#ml-norm-pick-in");
  const normPickOut = document.querySelector<HTMLButtonElement>("#ml-norm-pick-out");

  function setFeedsDisabled(disabled: boolean): void {
    document
      .querySelectorAll(
        ".ml-feeds-panel input, .ml-feeds-panel button, .ml-feeds-panel .ml-feeds-check input",
      )
      .forEach((el) => {
        (el as HTMLInputElement | HTMLButtonElement).disabled = disabled;
      });
  }

  if (!isTauriRuntime()) {
    if (hintEl) {
      hintEl.hidden = false;
      hintEl.textContent =
        "Feeds tools run in the desktop app (npm run tauri dev), not in the browser preview.";
    }
    setFeedsDisabled(true);
    return;
  }

  void (async () => {
    try {
      const h = await invoke<string>("feeds_python_hint");
      if (hintEl) {
        hintEl.hidden = false;
        hintEl.textContent = h;
      }
    } catch (e) {
      if (hintEl) {
        hintEl.hidden = false;
        hintEl.textContent = String(e);
      }
    }
  })();

  yfFetch?.addEventListener("click", async () => {
    const symbol = document.querySelector<HTMLInputElement>("#ml-yf-symbol")?.value.trim() ?? "";
    if (!symbol) {
      setLog(escapeHtml("Enter a symbol (e.g. AAPL)."), true);
      return;
    }
    const { save } = await import("@tauri-apps/plugin-dialog");
    const defaultPath = `${symbol.replace(/[^a-zA-Z0-9_-]/g, "_")}_otl.csv`;
    const out = await save({
      title: "Save OTL feed CSV",
      filters: [{ name: "CSV", extensions: ["csv"] }],
      defaultPath,
    });
    if (typeof out !== "string" || !out.length) return;

    const interval =
      document.querySelector<HTMLInputElement>("#ml-yf-interval")?.value.trim() || "1d";
    const start = document.querySelector<HTMLInputElement>("#ml-yf-start")?.value.trim() || null;
    const end = document.querySelector<HTMLInputElement>("#ml-yf-end")?.value.trim() || null;
    const autoAdjust =
      document.querySelector<HTMLInputElement>("#ml-yf-adjust")?.checked ?? false;

    yfFetch.disabled = true;
    setLog(escapeHtml(`Fetching ${symbol}…`));
    try {
      const res = await invoke<FeedsToolResult>("fetch_yfinance_feed", {
        args: {
          symbol,
          outputPath: out,
          interval,
          start,
          end,
          autoAdjust,
        },
      });
      const parts = [
        `yfinance exit ${res.exitCode}`,
        res.stdout ? `--- stdout ---\n${res.stdout}` : "",
        res.stderr ? `--- stderr ---\n${res.stderr}` : "",
      ];
      setLog(parts.filter(Boolean).map(escapeHtml).join("\n"), res.exitCode !== 0);
    } catch (e) {
      setLog(escapeHtml(String(e)), true);
    } finally {
      yfFetch.disabled = false;
    }
  });

  normPickIn?.addEventListener("click", async () => {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const f = await open({
      title: "Choose OHLCV CSV",
      filters: [{ name: "CSV", extensions: ["csv"] }, { name: "All", extensions: ["*"] }],
    });
    const p = dialogPickResultPath(f);
    const inp = document.querySelector<HTMLInputElement>("#ml-norm-in");
    if (p && inp) inp.value = p;
  });

  normPickOut?.addEventListener("click", async () => {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const p = await save({
      title: "Save OTL feed CSV",
      filters: [{ name: "CSV", extensions: ["csv"] }],
      defaultPath: "feed_otl.csv",
    });
    const inp = document.querySelector<HTMLInputElement>("#ml-norm-out");
    if (typeof p === "string" && p.length && inp) inp.value = p;
  });

  normRun?.addEventListener("click", async () => {
    const inputPath = document.querySelector<HTMLInputElement>("#ml-norm-in")?.value.trim() ?? "";
    const outputPath =
      document.querySelector<HTMLInputElement>("#ml-norm-out")?.value.trim() ?? "";
    if (!inputPath || !outputPath) {
      setLog(escapeHtml("Choose input CSV and output path."), true);
      return;
    }
    const dateColumn =
      document.querySelector<HTMLInputElement>("#ml-norm-date")?.value.trim() || "Date";
    const priceColumn =
      document.querySelector<HTMLInputElement>("#ml-norm-price")?.value.trim() || "Close";
    const volumeColumn =
      document.querySelector<HTMLInputElement>("#ml-norm-vol")?.value.trim() || "Volume";

    normRun.disabled = true;
    setLog(escapeHtml("Normalizing CSV…"));
    try {
      const res = await invoke<FeedsToolResult>("normalize_csv_feed", {
        args: {
          inputPath,
          outputPath,
          dateColumn,
          priceColumn,
          volumeColumn,
        },
      });
      const parts = [
        `normalize exit ${res.exitCode}`,
        res.stdout ? `--- stdout ---\n${res.stdout}` : "",
        res.stderr ? `--- stderr ---\n${res.stderr}` : "",
      ];
      setLog(parts.filter(Boolean).map(escapeHtml).join("\n"), res.exitCode !== 0);
    } catch (e) {
      setLog(escapeHtml(String(e)), true);
    } finally {
      normRun.disabled = false;
    }
  });
}

const SHELF_PREF_KEY = "marketlab.ui.shelves.v1";

type ShelfPrefs = {
  backtestCollapsed?: boolean;
  paramsCollapsed?: boolean;
};

function initShelfToggles(): void {
  let prefs: ShelfPrefs = {};
  try {
    const raw = localStorage.getItem(SHELF_PREF_KEY);
    if (raw) prefs = JSON.parse(raw) as ShelfPrefs;
  } catch {
    /* ignore */
  }

  function bind(
    shelf: "backtest" | "params",
    toggle: HTMLButtonElement,
    content: HTMLElement,
  ): void {
    const prefKey: keyof ShelfPrefs =
      shelf === "backtest" ? "backtestCollapsed" : "paramsCollapsed";
    const chevron = toggle.querySelector<HTMLSpanElement>(".ml-shelf-chevron");

    function setCollapsed(collapsed: boolean): void {
      prefs[prefKey] = collapsed;
      toggle.setAttribute("aria-expanded", collapsed ? "false" : "true");
      content.hidden = collapsed;
      if (chevron) chevron.textContent = collapsed ? "▶" : "▼";
      try {
        localStorage.setItem(SHELF_PREF_KEY, JSON.stringify(prefs));
      } catch {
        /* ignore */
      }
    }

    setCollapsed(prefs[prefKey] ?? false);

    toggle.addEventListener("click", () => {
      setCollapsed(!content.hidden);
    });
  }

  const tb = document.querySelector<HTMLButtonElement>(
    "#ml-shelf-toggle-backtest",
  );
  const cb = document.querySelector<HTMLElement>("#ml-shelf-backtest");
  const tp = document.querySelector<HTMLButtonElement>("#ml-shelf-toggle-params");
  const cp = document.querySelector<HTMLElement>("#ml-shelf-params");
  if (tb && cb) bind("backtest", tb, cb);
  if (tp && cp) bind("params", tp, cp);
}

initShelfToggles();
initFeedsPanel();
loadPersistedPaths();
void refreshManifestGraph();
