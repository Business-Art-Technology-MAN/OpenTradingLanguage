/**
 * Build manifest from scratch: strategy metadata, add feed/shader, execution order.
 */
import type { ParsedManifest } from "./manifest";

function esc(s: string): string {
  const d = document.createElement("div");
  d.textContent = s;
  return d.innerHTML;
}

export type ManifestOverviewHandlers = {
  onStrategyNameChange: (v: string) => void;
  onVersionChange: (v: string) => void;
  onAddShaderNode: () => void;
  onAddFeedNode: () => void;
  onAddPortfolioNode: () => void;
  onAddOutputNode: () => void;
  onAddAnalyticsNode: () => void;
  onMoveOrder: (index: number, direction: -1 | 1) => void;
  onRemoveFromOrder: (index: number) => void;
  onDeleteNodeOrFeed: (id: string) => void;
  onSaveManifest: () => void;
};

export function renderManifestOverviewPanel(
  container: HTMLElement,
  m: ParsedManifest,
  opts: {
    manifestPathSet: boolean;
    dirty: boolean;
    handlers: ManifestOverviewHandlers;
  },
): void {
  container.replaceChildren();

  const head = document.createElement("div");
  head.className = "ml-manifest-overview-head";
  head.innerHTML =
    `<p class="ml-manifest-overview-title">Strategy manifest</p>` +
    `<p class="ml-manifest-overview-hint">Add a <strong>feed</strong> (CSV) and a <strong>shader</strong> (OSL), set paths, then save. Select a node in the graph to edit details.</p>`;
  container.appendChild(head);

  const meta = document.createElement("div");
  meta.className = "ml-manifest-meta-grid";

  const l1 = document.createElement("label");
  l1.className = "ml-field-label";
  l1.textContent = "strategy_name";
  const s1 = document.createElement("input");
  s1.type = "text";
  s1.className = "ml-manifest-meta-input";
  s1.spellcheck = false;
  s1.value = m.strategyName;
  s1.addEventListener("input", () => opts.handlers.onStrategyNameChange(s1.value));

  const l2 = document.createElement("label");
  l2.className = "ml-field-label";
  l2.textContent = "version";
  const s2 = document.createElement("input");
  s2.type = "text";
  s2.className = "ml-manifest-meta-input";
  s2.spellcheck = false;
  s2.value = m.version;
  s2.addEventListener("input", () => opts.handlers.onVersionChange(s2.value));

  meta.appendChild(l1);
  meta.appendChild(s1);
  meta.appendChild(l2);
  meta.appendChild(s2);
  container.appendChild(meta);

  const addRow = document.createElement("div");
  addRow.className = "ml-manifest-add-row";
  const bShader = document.createElement("button");
  bShader.type = "button";
  bShader.className = "ml-btn ml-btn-compact";
  bShader.textContent = "Add shader…";
  bShader.title = "Append a surface shader node (pick .osl on disk)";
  bShader.addEventListener("click", () => opts.handlers.onAddShaderNode());
  const bFeed = document.createElement("button");
  bFeed.type = "button";
  bFeed.className = "ml-btn ml-btn-compact";
  bFeed.textContent = "Add feed…";
  bFeed.title = "Register a CSV data source (prepends to execution order)";
  bFeed.addEventListener("click", () => opts.handlers.onAddFeedNode());
  const bPf = document.createElement("button");
  bPf.type = "button";
  bPf.className = "ml-btn ml-btn-compact";
  bPf.textContent = "Add portfolio…";
  bPf.title = "Host node: merge multi-asset signals (after Run)";
  bPf.addEventListener("click", () => opts.handlers.onAddPortfolioNode());
  const bOut = document.createElement("button");
  bOut.type = "button";
  bOut.className = "ml-btn ml-btn-compact";
  bOut.textContent = "Add output…";
  bOut.title = "Host node: persist OTL or portfolio CSV to a path";
  bOut.addEventListener("click", () => opts.handlers.onAddOutputNode());
  const bAn = document.createElement("button");
  bAn.type = "button";
  bAn.className = "ml-btn ml-btn-compact";
  bAn.textContent = "Add analytics…";
  bAn.title = "Host node: wealth curve + risk stats after Run (reads OTL or portfolio CSV)";
  bAn.addEventListener("click", () => opts.handlers.onAddAnalyticsNode());
  addRow.appendChild(bShader);
  addRow.appendChild(bFeed);
  addRow.appendChild(bPf);
  addRow.appendChild(bOut);
  addRow.appendChild(bAn);
  container.appendChild(addRow);

  const secNodes = document.createElement("p");
  secNodes.className = "ml-manifest-section-label";
  secNodes.textContent = "Nodes & feeds";
  container.appendChild(secNodes);

  const nodeList = document.createElement("ul");
  nodeList.className = "ml-manifest-node-list";

  const knownIds = new Set<string>();
  for (const n of m.nodes) knownIds.add(n.id);
  for (const k of Object.keys(m.dataSources)) knownIds.add(k);

  const sortedIds = [...knownIds].sort();
  if (sortedIds.length === 0) {
    const li = document.createElement("li");
    li.className = "ml-manifest-node-li ml-placeholder";
    li.textContent = "No nodes yet — use Add feed / Add shader.";
    nodeList.appendChild(li);
  } else {
    for (const id of sortedIds) {
      const li = document.createElement("li");
      li.className = "ml-manifest-node-li";
      const isFeed = Object.prototype.hasOwnProperty.call(m.dataSources, id);
      const node = m.nodes.find((x) => x.id === id);
      let badge = "ref";
      if (node?.family === "shader") badge = "shader";
      else if (isFeed && !node) badge = "feed";

      const left = document.createElement("span");
      left.className = "ml-manifest-node-id";
      left.innerHTML = `<span class="ml-manifest-badge">${esc(badge)}</span> ${esc(id)}`;

      const del = document.createElement("button");
      del.type = "button";
      del.className = "ml-btn ml-btn-compact ml-manifest-node-del";
      del.textContent = "Delete";
      del.title = "Remove this node or feed from the manifest";
      del.addEventListener("click", () => opts.handlers.onDeleteNodeOrFeed(id));

      li.appendChild(left);
      li.appendChild(del);
      nodeList.appendChild(li);
    }
  }
  container.appendChild(nodeList);

  const secOrder = document.createElement("p");
  secOrder.className = "ml-manifest-section-label";
  secOrder.textContent = "execution_order";
  container.appendChild(secOrder);

  if (m.executionOrder.length === 0) {
    const p = document.createElement("p");
    p.className = "ml-placeholder ml-manifest-order-empty";
    p.textContent = "Empty — add nodes above.";
    container.appendChild(p);
  } else {
    const ol = document.createElement("ol");
    ol.className = "ml-manifest-exec-list";
    m.executionOrder.forEach((id, index) => {
      const li = document.createElement("li");
      li.className = "ml-manifest-exec-item";

      const lab = document.createElement("span");
      lab.className = "ml-manifest-exec-id";
      lab.textContent = id;

      const btns = document.createElement("span");
      btns.className = "ml-manifest-exec-btns";

      const up = document.createElement("button");
      up.type = "button";
      up.className = "ml-btn ml-btn-compact";
      up.textContent = "↑";
      up.disabled = index === 0;
      up.addEventListener("click", () => opts.handlers.onMoveOrder(index, -1));

      const dn = document.createElement("button");
      dn.type = "button";
      dn.className = "ml-btn ml-btn-compact";
      dn.textContent = "↓";
      dn.disabled = index === m.executionOrder.length - 1;
      dn.addEventListener("click", () => opts.handlers.onMoveOrder(index, 1));

      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "ml-btn ml-btn-compact";
      rm.textContent = "×";
      rm.title = "Remove this id from execution_order only";
      rm.addEventListener("click", () => opts.handlers.onRemoveFromOrder(index));

      btns.appendChild(up);
      btns.appendChild(dn);
      btns.appendChild(rm);
      li.appendChild(lab);
      li.appendChild(btns);
      ol.appendChild(li);
    });
    container.appendChild(ol);
  }

  const actions = document.createElement("div");
  actions.className = "ml-param-actions";

  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.className = "ml-btn ml-btn-compact ml-btn-primary";
  saveBtn.textContent = opts.dirty ? "Save manifest *" : "Save manifest";
  saveBtn.disabled = !opts.manifestPathSet || !opts.dirty;
  saveBtn.title = opts.manifestPathSet
    ? "Write manifest JSON to disk"
    : "Set manifest path in Backtest first";
  saveBtn.addEventListener("click", () => opts.handlers.onSaveManifest());
  actions.appendChild(saveBtn);

  container.appendChild(actions);
}

export type FeedNodePanelHandlers = {
  onCsvPathChange: (path: string) => void;
  onBrowseCsv: () => void;
  onSaveManifest: () => void;
  onClearSelection: () => void;
};

export function renderFeedNodePanel(
  container: HTMLElement,
  feedId: string,
  csvPath: string,
  opts: {
    manifestPathSet: boolean;
    dirty: boolean;
    handlers: FeedNodePanelHandlers;
  },
): void {
  container.replaceChildren();

  const head = document.createElement("div");
  head.className = "ml-param-head";
  head.innerHTML = `<div class="ml-param-node-id">${esc(feedId)}</div><div class="ml-param-osl">data_sources · CSV feed</div>`;
  container.appendChild(head);

  const row = document.createElement("div");
  row.className = "ml-field-row ml-manifest-feed-row";

  const inp = document.createElement("input");
  inp.type = "text";
  inp.className = "ml-manifest-meta-input";
  inp.spellcheck = false;
  inp.value = csvPath;
  inp.placeholder = "path/to/feed.csv (relative to manifest is best)";
  inp.addEventListener("input", () => opts.handlers.onCsvPathChange(inp.value));

  const browse = document.createElement("button");
  browse.type = "button";
  browse.className = "ml-btn ml-btn-compact";
  browse.textContent = "Browse…";
  browse.addEventListener("click", () => opts.handlers.onBrowseCsv());

  row.appendChild(inp);
  row.appendChild(browse);
  container.appendChild(row);

  const actions = document.createElement("div");
  actions.className = "ml-param-actions";

  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "ml-btn ml-btn-compact";
  clearBtn.textContent = "Clear selection";
  clearBtn.addEventListener("click", () => opts.handlers.onClearSelection());
  actions.appendChild(clearBtn);

  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.className = "ml-btn ml-btn-compact ml-btn-primary";
  saveBtn.textContent = opts.dirty ? "Save manifest *" : "Save manifest";
  saveBtn.disabled = !opts.manifestPathSet || !opts.dirty;
  saveBtn.addEventListener("click", () => opts.handlers.onSaveManifest());
  actions.appendChild(saveBtn);

  container.appendChild(actions);
}
