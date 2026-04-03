/**
 * Gaffer/Blender-inspired parameter rows for manifest shader node.params (no OSL source edit).
 */
import type { ManifestNode } from "./manifest";
import { isShaderParamNode } from "./manifest";

function esc(s: string): string {
  const d = document.createElement("div");
  d.textContent = s;
  return d.innerHTML;
}

const NUM_RE = /^-?\d*\.?\d+(?:[eE][+-]?\d+)?$/;

function looksNumeric(s: string): boolean {
  const t = s.trim();
  return t.length > 0 && NUM_RE.test(t) && Number.isFinite(Number(t));
}

function isUnitInterval(n: number): boolean {
  return n >= 0 && n <= 1;
}

export type ShaderParamPanelHandlers = {
  /** Manifest `nodes[].osl_file` — path relative to manifest (or absolute). */
  onOslFileChange: (relativePath: string) => void;
  /** Desktop: open file dialog and set `osl_file` (same rules as Add shader…). */
  onBrowseOsl?: () => void | Promise<void>;
  onValueChange: (key: string, value: string) => void;
  onRenameKey: (oldKey: string, newKey: string) => void;
  onRemoveKey: (key: string) => void;
  onAddParam: () => void;
  onSaveManifest: () => void;
  onClearSelection: () => void;
  /** Read `osl_file` beside the manifest and add missing param keys from the shader signature. */
  onDiscoverFromOsl?: () => void | Promise<void>;
};

function orderedParamKeys(
  keys: string[],
  order: string[] | null | undefined,
): string[] {
  if (!order || order.length === 0) return [...keys].sort();
  const set = new Set(keys);
  const out: string[] = [];
  for (const k of order) {
    if (set.has(k)) out.push(k);
  }
  const rest = keys.filter((k) => !out.includes(k)).sort();
  return [...out, ...rest];
}

export function renderShaderParamPanel(
  container: HTMLElement,
  node: ManifestNode | null,
  opts: {
    manifestPathSet: boolean;
    dirty: boolean;
    handlers: ShaderParamPanelHandlers;
    /** Prefer this order (e.g. OSL surface parameter order); unknown keys follow sorted. */
    keysOrder?: string[] | null;
    discover?: { disabled: boolean; hint?: string | null };
  },
): void {
  container.replaceChildren();

  if (!node) {
    const p = document.createElement("p");
    p.className = "ml-placeholder";
    p.textContent =
      "Click a shader node in the graph to edit its manifest parameters (no code required).";
    container.appendChild(p);
    return;
  }

  if (!isShaderParamNode(node)) {
    const p = document.createElement("p");
    p.className = "ml-placeholder";
    p.innerHTML = `This node (<strong>${esc(node.id)}</strong>) is not a shader layer. Select a node with <code>family: shader</code> or <code>node_type: surface</code>.`;
    container.appendChild(p);
    return;
  }

  const head = document.createElement("div");
  head.className = "ml-param-head";

  const idLine = document.createElement("div");
  idLine.className = "ml-param-node-id";
  idLine.textContent = node.id;
  head.appendChild(idLine);

  const oslRow = document.createElement("div");
  oslRow.className = "ml-field-row ml-manifest-feed-row";
  const oslInp = document.createElement("input");
  oslInp.type = "text";
  oslInp.className = "ml-manifest-meta-input";
  oslInp.spellcheck = false;
  oslInp.placeholder = "path/to/strategy.osl";
  oslInp.title = "osl_file — relative to manifest directory, or absolute";
  oslInp.value = node.oslFile ?? "";
  oslInp.addEventListener("input", () => {
    opts.handlers.onOslFileChange(oslInp.value);
  });

  const browseOsl = document.createElement("button");
  browseOsl.type = "button";
  browseOsl.className = "ml-btn ml-btn-compact";
  browseOsl.textContent = "Browse…";
  browseOsl.title = "Choose .osl / .otl on disk";
  if (opts.handlers.onBrowseOsl) {
    browseOsl.addEventListener("click", () => {
      void Promise.resolve(opts.handlers.onBrowseOsl!());
    });
  } else {
    browseOsl.disabled = true;
    browseOsl.title = "Available in the desktop app";
  }

  oslRow.appendChild(oslInp);
  oslRow.appendChild(browseOsl);
  head.appendChild(oslRow);

  const oslHint = document.createElement("p");
  oslHint.className = "ml-param-hint";
  oslHint.textContent = "Shader file (osl_file) — tune parameters below after assigning a path.";
  head.appendChild(oslHint);

  container.appendChild(head);

  const keys = orderedParamKeys(Object.keys(node.params), opts.keysOrder);

  const form = document.createElement("div");
  form.className = "ml-param-form";

  if (keys.length === 0) {
    const hint = document.createElement("p");
    hint.className = "ml-param-hint";
    hint.textContent =
      "No parameters yet. Values map to OSL shader parameters by name. Add a row to tune without editing source.";
    form.appendChild(hint);
  }

  for (const key of keys) {
    const val = node.params[key] ?? "";
    const row = document.createElement("div");
    row.className = "ml-param-row";

    const keyWrap = document.createElement("div");
    keyWrap.className = "ml-param-key-wrap";
    const keyInp = document.createElement("input");
    keyInp.type = "text";
    keyInp.className = "ml-param-key";
    keyInp.value = key;
    keyInp.spellcheck = false;
    keyInp.title = "Parameter name (OSL symbol)";
    keyInp.addEventListener("change", () => {
      const nk = keyInp.value.trim();
      if (nk && nk !== key) opts.handlers.onRenameKey(key, nk);
    });
    keyWrap.appendChild(keyInp);

    const valWrap = document.createElement("div");
    valWrap.className = "ml-param-val-wrap";

    const num = Number(val.trim());
    const useRange =
      looksNumeric(val) && Number.isFinite(num) && isUnitInterval(num);

    if (useRange) {
      const rng = document.createElement("input");
      rng.type = "range";
      rng.min = "0";
      rng.max = "1";
      rng.step = "0.001";
      rng.value = String(num);
      rng.className = "ml-param-range";
      const numInp = document.createElement("input");
      numInp.type = "number";
      numInp.step = "any";
      numInp.value = val.trim();
      numInp.className = "ml-param-num";
      const sync = (s: string) => {
        opts.handlers.onValueChange(key, s);
      };
      rng.addEventListener("input", () => {
        numInp.value = rng.value;
        sync(rng.value);
      });
      numInp.addEventListener("input", () => {
        rng.value = numInp.value;
        sync(numInp.value);
      });
      valWrap.appendChild(rng);
      valWrap.appendChild(numInp);
    } else if (looksNumeric(val)) {
      const numInp = document.createElement("input");
      numInp.type = "number";
      numInp.step = "any";
      numInp.value = val.trim();
      numInp.className = "ml-param-num ml-param-num-wide";
      numInp.addEventListener("input", () => {
        opts.handlers.onValueChange(key, numInp.value);
      });
      valWrap.appendChild(numInp);
    } else {
      const txt = document.createElement("input");
      txt.type = "text";
      txt.value = val;
      txt.className = "ml-param-text";
      txt.spellcheck = false;
      txt.addEventListener("input", () => {
        opts.handlers.onValueChange(key, txt.value);
      });
      valWrap.appendChild(txt);
    }

    const rm = document.createElement("button");
    rm.type = "button";
    rm.className = "ml-btn ml-btn-compact ml-param-remove";
    rm.title = "Remove parameter";
    rm.textContent = "×";
    rm.addEventListener("click", () => opts.handlers.onRemoveKey(key));

    row.appendChild(keyWrap);
    row.appendChild(valWrap);
    row.appendChild(rm);
    form.appendChild(row);
  }

  container.appendChild(form);

  const actions = document.createElement("div");
  actions.className = "ml-param-actions";

  if (opts.handlers.onDiscoverFromOsl) {
    const discBtn = document.createElement("button");
    discBtn.type = "button";
    discBtn.className = "ml-btn ml-btn-compact";
    discBtn.textContent = "Discover from OSL";
    discBtn.disabled = opts.discover?.disabled ?? false;
    discBtn.title =
      opts.discover?.hint ??
      "Read the node osl_file (path relative to manifest) and add missing parameters with defaults.";
    discBtn.addEventListener("click", () => {
      void Promise.resolve(opts.handlers.onDiscoverFromOsl!());
    });
    actions.appendChild(discBtn);
  }

  const addBtn = document.createElement("button");
  addBtn.type = "button";
  addBtn.className = "ml-btn ml-btn-compact";
  addBtn.textContent = "Add parameter";
  addBtn.addEventListener("click", () => opts.handlers.onAddParam());
  actions.appendChild(addBtn);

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
  saveBtn.title = opts.manifestPathSet
    ? "Write manifest JSON to disk"
    : "Set manifest path in Backtest first";
  saveBtn.addEventListener("click", () => opts.handlers.onSaveManifest());
  actions.appendChild(saveBtn);

  container.appendChild(actions);
}
