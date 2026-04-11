/**
 * Parameters shelf for host portfolio and output_sink manifest nodes.
 */
import type { AnalyticsSnapshot } from "./analyticsMetrics";
import type { ManifestNode } from "./manifest";

function esc(s: string): string {
  const d = document.createElement("div");
  d.textContent = s;
  return d.innerHTML;
}

export type PortfolioPanelHandlers = {
  onParamChange: (key: string, value: string) => void;
  onSaveManifest: () => void;
  onClearSelection: () => void;
};

export function renderPortfolioPanel(
  container: HTMLElement,
  node: ManifestNode,
  opts: {
    manifestPathSet: boolean;
    dirty: boolean;
    handlers: PortfolioPanelHandlers;
  },
): void {
  container.replaceChildren();

  const head = document.createElement("div");
  head.className = "ml-param-head";
  head.innerHTML = `<div class="ml-param-node-id">${esc(node.id)}</div><div class="ml-param-osl">host · portfolio</div>`;
  container.appendChild(head);

  const hint = document.createElement("p");
  hint.className = "ml-param-hint";
  hint.textContent =
    "Filters OTL signals CSV rows by layer_id (shader node ids). Chain portfolios via source_key. Writes artifact_path after Run.";
  container.appendChild(hint);

  const fields: Array<{ key: string; label: string; placeholder: string }> = [
    { key: "mode", label: "mode", placeholder: "concat" },
    { key: "upstream_ids", label: "upstream_ids", placeholder: "sh_a, sh_b (shader node ids)" },
    { key: "source_key", label: "source_key", placeholder: "otl or prior portfolio node id" },
    { key: "artifact_path", label: "artifact_path", placeholder: "signals/portfolio.csv" },
  ];

  const form = document.createElement("div");
  form.className = "ml-param-form";
  for (const f of fields) {
    const row = document.createElement("div");
    row.className = "ml-param-row";
    const lab = document.createElement("label");
    lab.className = "ml-field-label";
    lab.textContent = f.label;
    const inp = document.createElement("input");
    inp.type = "text";
    inp.className = "ml-param-text";
    inp.spellcheck = false;
    inp.placeholder = f.placeholder;
    inp.value = node.params[f.key] ?? "";
    inp.addEventListener("input", () => opts.handlers.onParamChange(f.key, inp.value));
    row.appendChild(lab);
    row.appendChild(inp);
    form.appendChild(row);
  }
  container.appendChild(form);

  const actions = document.createElement("div");
  actions.className = "ml-param-actions";
  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "ml-btn ml-btn-compact";
  clearBtn.textContent = "Clear selection";
  clearBtn.addEventListener("click", () => opts.handlers.onClearSelection());
  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.className = "ml-btn ml-btn-compact ml-btn-primary";
  saveBtn.textContent = opts.dirty ? "Save manifest *" : "Save manifest";
  saveBtn.disabled = !opts.manifestPathSet || !opts.dirty;
  saveBtn.addEventListener("click", () => opts.handlers.onSaveManifest());
  actions.appendChild(clearBtn);
  actions.appendChild(saveBtn);
  container.appendChild(actions);
}

export type OutputSinkPanelHandlers = {
  onParamChange: (key: string, value: string) => void;
  onBrowsePath: () => void;
  onSaveManifest: () => void;
  onClearSelection: () => void;
};

export function renderOutputSinkPanel(
  container: HTMLElement,
  node: ManifestNode,
  opts: {
    manifestPathSet: boolean;
    dirty: boolean;
    browseDisabled: boolean;
    handlers: OutputSinkPanelHandlers;
  },
): void {
  container.replaceChildren();

  const head = document.createElement("div");
  head.className = "ml-param-head";
  head.innerHTML = `<div class="ml-param-node-id">${esc(node.id)}</div><div class="ml-param-osl">host · output</div>`;
  container.appendChild(head);

  const hint = document.createElement("p");
  hint.className = "ml-param-hint";
  hint.textContent =
    "Persists OTL or portfolio CSV after Run. source_node empty = primary OTL output; otherwise a portfolio node id.";
  container.appendChild(hint);

  const row = document.createElement("div");
  row.className = "ml-field-row ml-manifest-feed-row";
  const inp = document.createElement("input");
  inp.type = "text";
  inp.className = "ml-manifest-meta-input";
  inp.spellcheck = false;
  inp.placeholder = "signals/my_output.csv";
  inp.value = node.params.file_path ?? "";
  inp.addEventListener("input", () => opts.handlers.onParamChange("file_path", inp.value));
  const browse = document.createElement("button");
  browse.type = "button";
  browse.className = "ml-btn ml-btn-compact";
  browse.textContent = "Save as…";
  browse.disabled = opts.browseDisabled;
  browse.addEventListener("click", () => opts.handlers.onBrowsePath());
  row.appendChild(inp);
  row.appendChild(browse);
  container.appendChild(row);

  const srcRow = document.createElement("div");
  srcRow.className = "ml-param-row";
  const srcLab = document.createElement("label");
  srcLab.className = "ml-field-label";
  srcLab.textContent = "source_node";
  const srcInp = document.createElement("input");
  srcInp.type = "text";
  srcInp.className = "ml-param-text";
  srcInp.placeholder = "otl (default) or portfolio id";
  srcInp.value = node.params.source_node ?? "";
  srcInp.addEventListener("input", () =>
    opts.handlers.onParamChange("source_node", srcInp.value),
  );
  srcRow.appendChild(srcLab);
  srcRow.appendChild(srcInp);
  container.appendChild(srcRow);

  const actions = document.createElement("div");
  actions.className = "ml-param-actions";
  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "ml-btn ml-btn-compact";
  clearBtn.textContent = "Clear selection";
  clearBtn.addEventListener("click", () => opts.handlers.onClearSelection());
  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.className = "ml-btn ml-btn-compact ml-btn-primary";
  saveBtn.textContent = opts.dirty ? "Save manifest *" : "Save manifest";
  saveBtn.disabled = !opts.manifestPathSet || !opts.dirty;
  saveBtn.addEventListener("click", () => opts.handlers.onSaveManifest());
  actions.appendChild(clearBtn);
  actions.appendChild(saveBtn);
  container.appendChild(actions);
}

export type AnalyticsPanelHandlers = {
  onParamChange: (key: string, value: string) => void;
  onSaveManifest: () => void;
  onClearSelection: () => void;
};

function fmtPct(x: number): string {
  if (!Number.isFinite(x)) return "—";
  return `${(x * 100).toFixed(2)}%`;
}

function fmtNum(x: number): string {
  if (!Number.isFinite(x)) return "—";
  return x.toFixed(4);
}

/** SVG polyline chart for cumulative equity / wealth series (shared by analytics + signals preview). */
export function wealthChartSvg(wealth: number[], w: number, h: number): string {
  if (wealth.length < 2) {
    return `<svg width="${w}" height="${h}" class="ml-analytics-chart-svg" aria-hidden="true"><text x="8" y="${h / 2}" fill="var(--ml-text-dim)" font-size="10">Not enough points</text></svg>`;
  }
  const pad = 8;
  let minV = wealth[0]!;
  let maxV = wealth[0]!;
  for (const v of wealth) {
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const span = Math.max(maxV - minV, 1e-9);
  const innerW = w - pad * 2;
  const innerH = h - pad * 2;
  const n = wealth.length;
  const pts = wealth
    .map((v, i) => {
      const x = pad + (i / (n - 1)) * innerW;
      const y = pad + innerH - ((v - minV) / span) * innerH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return `<svg width="${w}" height="${h}" class="ml-analytics-chart-svg" viewBox="0 0 ${w} ${h}" aria-hidden="true">
    <polyline fill="none" stroke="var(--ml-accent-muted)" stroke-width="1.5" points="${pts}" />
  </svg>`;
}

/** Host analytics: params + post-run wealth chart and risk metrics. */
export function renderAnalyticsPanel(
  container: HTMLElement,
  node: ManifestNode,
  opts: {
    manifestPathSet: boolean;
    dirty: boolean;
    snapshot: AnalyticsSnapshot | null;
    handlers: AnalyticsPanelHandlers;
  },
): void {
  container.replaceChildren();

  const head = document.createElement("div");
  head.className = "ml-param-head";
  head.innerHTML = `<div class="ml-param-node-id">${esc(node.id)}</div><div class="ml-param-osl">host · analytics</div>`;
  container.appendChild(head);

  const hint = document.createElement("p");
  hint.className = "ml-param-hint";
  hint.textContent =
    "After Run: charts cumulative wealth (from per-period returns in return_column) and summary risk stats. Add more metrics in analyticsMetrics.ts over time.";
  container.appendChild(hint);

  const fields: Array<{ key: string; label: string; placeholder: string }> = [
    { key: "source_node", label: "source_node", placeholder: "otl or portfolio id" },
    { key: "return_column", label: "return_column", placeholder: "out_0" },
    { key: "periods_per_year", label: "periods_per_year", placeholder: "252" },
    { key: "risk_free_annual", label: "risk_free_annual", placeholder: "0" },
  ];

  const form = document.createElement("div");
  form.className = "ml-param-form";
  for (const f of fields) {
    const row = document.createElement("div");
    row.className = "ml-param-row";
    const lab = document.createElement("label");
    lab.className = "ml-field-label";
    lab.textContent = f.label;
    const inp = document.createElement("input");
    inp.type = "text";
    inp.className = "ml-param-text";
    inp.spellcheck = false;
    inp.placeholder = f.placeholder;
    inp.value = node.params[f.key] ?? "";
    inp.addEventListener("input", () => opts.handlers.onParamChange(f.key, inp.value));
    row.appendChild(lab);
    row.appendChild(inp);
    form.appendChild(row);
  }
  container.appendChild(form);

  const viz = document.createElement("div");
  viz.className = "ml-analytics-viz";
  if (opts.snapshot && opts.snapshot.wealth.length > 0) {
    const m = opts.snapshot.metrics;
    const tbl = document.createElement("table");
    tbl.className = "ml-analytics-metrics";
    const metricRows: [string, string][] = [
      ["Annualized return", fmtPct(m.annualizedReturn)],
      ["Annualized volatility", fmtPct(m.annualizedVolatility)],
      ["Sharpe ratio", fmtNum(m.sharpeRatio)],
      ["Maximum drawdown", fmtPct(m.maxDrawdown)],
      ["Periods (n)", String(m.nPeriods)],
    ];
    for (const [k, v] of metricRows) {
      const tr = document.createElement("tr");
      const td0 = document.createElement("td");
      td0.textContent = k;
      const td1 = document.createElement("td");
      td1.textContent = v;
      tr.appendChild(td0);
      tr.appendChild(td1);
      tbl.appendChild(tr);
    }
    viz.appendChild(tbl);
    const chartWrap = document.createElement("div");
    chartWrap.className = "ml-analytics-chart-wrap";
    chartWrap.innerHTML = wealthChartSvg(opts.snapshot.wealth, 280, 120);
    const cap = document.createElement("div");
    cap.className = "ml-analytics-chart-caption";
    cap.textContent = "Cumulative wealth index (starts at 1)";
    chartWrap.appendChild(cap);
    viz.appendChild(chartWrap);
    if (opts.snapshot.warning) {
      const wp = document.createElement("p");
      wp.className = "ml-param-hint";
      wp.textContent = opts.snapshot.warning;
      viz.appendChild(wp);
    }
  } else {
    const p = document.createElement("p");
    p.className = "ml-placeholder";
    p.textContent =
      "Run a successful backtest with this node in the manifest to populate metrics and chart.";
    viz.appendChild(p);
  }
  container.appendChild(viz);

  const actions = document.createElement("div");
  actions.className = "ml-param-actions";
  const clearBtn2 = document.createElement("button");
  clearBtn2.type = "button";
  clearBtn2.className = "ml-btn ml-btn-compact";
  clearBtn2.textContent = "Clear selection";
  clearBtn2.addEventListener("click", () => opts.handlers.onClearSelection());
  const saveBtn2 = document.createElement("button");
  saveBtn2.type = "button";
  saveBtn2.className = "ml-btn ml-btn-compact ml-btn-primary";
  saveBtn2.textContent = opts.dirty ? "Save manifest *" : "Save manifest";
  saveBtn2.disabled = !opts.manifestPathSet || !opts.dirty;
  saveBtn2.addEventListener("click", () => opts.handlers.onSaveManifest());
  actions.appendChild(clearBtn2);
  actions.appendChild(saveBtn2);
  container.appendChild(actions);
}
