import type { GraphEdgeDisplay, GraphNodeDisplay } from "./manifest";

const NODE_W = 130;
const NODE_H = 40;
const GAP = 18;
const PAD_X = 14;
const PAD_Y = 14;

function classForKind(k: GraphNodeDisplay["kind"]): string {
  if (k === "shader") return "ml-graph-node ml-graph-node-shader";
  if (k === "feed") return "ml-graph-node ml-graph-node-feed";
  return "ml-graph-node ml-graph-node-other";
}

export type GraphRenderModel = {
  nodes: GraphNodeDisplay[];
  edges: GraphEdgeDisplay[];
};

export type GraphRenderOptions = {
  selectedNodeId?: string | null;
  onNodeSelect?: (nodeId: string) => void;
};

/**
 * Render an SVG node network into `container` (replaces children).
 */
export function renderGraphNetwork(
  container: HTMLElement,
  model: GraphRenderModel | null,
  opts?: GraphRenderOptions,
): void {
  container.replaceChildren();
  if (!model || model.nodes.length === 0) {
    return;
  }

  const n = model.nodes.length;
  const svgW = PAD_X * 2 + n * NODE_W + Math.max(0, n - 1) * GAP;
  const svgH = PAD_Y * 2 + NODE_H + 36;

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${svgW} ${svgH}`);
  svg.setAttribute("class", "ml-graph-svg");
  svg.setAttribute("preserveAspectRatio", "xMinYMid meet");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Execution graph");

  const indexById = new Map<string, number>();
  model.nodes.forEach((node, i) => indexById.set(node.id, i));

  const box = (i: number) => {
    const x = PAD_X + i * (NODE_W + GAP);
    const y = PAD_Y;
    return {
      x,
      y,
      cx: x + NODE_W / 2,
      cy: y + NODE_H / 2,
      right: x + NODE_W,
      left: x,
    };
  };

  const markerId = `ml-graph-arrow-${Math.random().toString(36).slice(2, 9)}`;
  const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
  const marker = document.createElementNS("http://www.w3.org/2000/svg", "marker");
  marker.setAttribute("id", markerId);
  marker.setAttribute("markerWidth", "8");
  marker.setAttribute("markerHeight", "8");
  marker.setAttribute("refX", "6");
  marker.setAttribute("refY", "4");
  marker.setAttribute("orient", "auto");
  const mp = document.createElementNS("http://www.w3.org/2000/svg", "path");
  mp.setAttribute("d", "M0,0 L8,4 L0,8 z");
  mp.setAttribute("class", "ml-graph-arrow-head");
  marker.appendChild(mp);
  defs.appendChild(marker);
  svg.appendChild(defs);

  for (const e of model.edges) {
    const iFrom = indexById.get(e.from);
    const iTo = indexById.get(e.to);
    if (iFrom === undefined || iTo === undefined) continue;
    const a = box(iFrom);
    const b = box(iTo);
    const y = a.cy;
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    let d: string;
    if (iTo > iFrom) {
      d = `M ${a.right} ${y} L ${b.left} ${y}`;
    } else if (iTo < iFrom) {
      const drop = 22;
      const yLow = y + drop;
      d = `M ${a.right} ${y} L ${a.right + 24} ${y} L ${a.right + 24} ${yLow} L ${b.left - 24} ${yLow} L ${b.left - 24} ${y} L ${b.left} ${y}`;
    } else {
      continue;
    }
    path.setAttribute("d", d);
    path.setAttribute("fill", "none");
    path.setAttribute("class", `ml-graph-edge ml-graph-edge-${e.style}`);
    path.setAttribute("marker-end", `url(#${markerId})`);
    svg.appendChild(path);

    if (e.label && iFrom !== iTo) {
      const drop = 22;
      const lx = (Math.min(a.right, b.left) + Math.max(a.right, b.left)) / 2;
      const ly = iTo > iFrom ? y - 6 : y + drop + 4;
      const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
      text.setAttribute("x", String(lx));
      text.setAttribute("y", String(ly));
      text.setAttribute("text-anchor", "middle");
      text.setAttribute("class", "ml-graph-edge-label");
      text.textContent = e.label.length > 28 ? `${e.label.slice(0, 25)}…` : e.label;
      svg.appendChild(text);
    }
  }

  const selectedId = opts?.selectedNodeId ?? null;
  const onSelect = opts?.onNodeSelect;

  model.nodes.forEach((node, i) => {
    const { x, y } = box(i);
    const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("data-node-id", node.id);
    g.style.cursor = onSelect ? "pointer" : "default";
    const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    rect.setAttribute("x", String(x));
    rect.setAttribute("y", String(y));
    rect.setAttribute("width", String(NODE_W));
    rect.setAttribute("height", String(NODE_H));
    rect.setAttribute("rx", "4");
    let cls = classForKind(node.kind);
    if (selectedId === node.id) cls += " ml-graph-node-selected";
    rect.setAttribute("class", cls);
    g.appendChild(rect);

    const t1 = document.createElementNS("http://www.w3.org/2000/svg", "text");
    t1.setAttribute("x", String(x + NODE_W / 2));
    t1.setAttribute("y", String(y + 15));
    t1.setAttribute("text-anchor", "middle");
    t1.setAttribute("class", "ml-graph-node-title");
    t1.textContent = node.title.length > 18 ? `${node.title.slice(0, 16)}…` : node.title;
    g.appendChild(t1);

    const t2 = document.createElementNS("http://www.w3.org/2000/svg", "text");
    t2.setAttribute("x", String(x + NODE_W / 2));
    t2.setAttribute("y", String(y + 30));
    t2.setAttribute("text-anchor", "middle");
    t2.setAttribute("class", "ml-graph-node-sub");
    const sub =
      node.subtitle.length > 22 ? `${node.subtitle.slice(0, 20)}…` : node.subtitle;
    t2.textContent = sub;
    g.appendChild(t2);

    if (onSelect) {
      g.addEventListener("click", (ev) => {
        ev.stopPropagation();
        onSelect(node.id);
      });
    }

    svg.appendChild(g);
  });

  container.appendChild(svg);
}
