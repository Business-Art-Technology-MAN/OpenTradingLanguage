import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Panel,
  addEdge,
  useNodesState,
  useEdgesState,
  Handle,
  Position,
  ConnectionMode,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
  type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { ParsedManifest } from "./manifest";
import {
  flowToParsedManifest,
  graphDocumentToFlowEdges,
  graphDocumentToFlowNodes,
  parsedManifestToGraphDocument,
  type FlowNodeData,
} from "./graphFlowBridge";
import type { GraphEditorHandle } from "./graphEditorTypes";
import { SHADER_GRAPH_RESERVED_KEYS } from "./graphIr";

type Props = {
  onGraphChange: (m: ParsedManifest) => void;
  onNodeSelect: (id: string | null) => void;
  onShaderParamChange?: (nodeId: string, key: string, value: string) => void;
  getMeta: () => Pick<
    ParsedManifest,
    "strategyName" | "version" | "getattributeBindings" | "probeTargets"
  >;
  getUniqueFeedId: () => string;
  getUniqueShaderId: () => string;
  getUniquePortfolioId: () => string;
  getUniqueOutputId: () => string;
  getUniqueAnalyticsId: () => string;
};

const SHADER_RESERVED = new Set<string>(SHADER_GRAPH_RESERVED_KEYS);

const NUM_RE = /^-?\d*\.?\d+(?:[eE][+-]?\d+)?$/;

function looksNumericString(s: string): boolean {
  const t = s.trim();
  return t.length > 0 && NUM_RE.test(t) && Number.isFinite(Number(t));
}

function graphTopoSig(nodes: Node[], edges: Edge[]): string {
  const n = nodes
    .map((nd) => {
      const d = nd.data as FlowNodeData;
      return `${nd.id}|${d.graphType}|${JSON.stringify(d.params)}`;
    })
    .sort()
    .join(";");
  const e = edges
    .map((ed) => `${ed.source}->${ed.target}`)
    .sort()
    .join(";");
  return `${n}||${e}`;
}

function FeedNode({ data, selected }: NodeProps) {
  const d = data as FlowNodeData;
  const p = d.params.csv_path ?? "";
  return (
    <div
      className={`ml-flow-node ml-flow-node-feed ${selected ? "ml-flow-node-sel" : ""}`}
    >
      <Handle
        type="target"
        position={Position.Left}
        id="in"
        className="ml-flow-handle-hidden"
      />
      <div className="ml-flow-node-title">Feed</div>
      <div className="ml-flow-node-sub">
        {p.length > 22 ? `${p.slice(0, 20)}…` : p}
      </div>
      <Handle type="source" position={Position.Right} id="out" />
    </div>
  );
}

function ShaderNode({
  id,
  data,
  selected,
  onShaderParamChange,
}: NodeProps & {
  onShaderParamChange?: (nodeId: string, key: string, value: string) => void;
}) {
  const d = data as FlowNodeData;
  const name = d.params.osl_file ?? "shader.osl";
  const tunable = Object.entries(d.params)
    .filter(([k]) => !SHADER_RESERVED.has(k))
    .sort(([a], [b]) => a.localeCompare(b));
  const rows = tunable.slice(0, 5);

  return (
    <div
      className={`ml-flow-node ml-flow-node-shader ${selected ? "ml-flow-node-sel" : ""}`}
    >
      <Handle type="target" position={Position.Left} id="in" />
      <div className="ml-flow-node-title">Shader</div>
      <div className="ml-flow-node-sub">
        {name.length > 22 ? `${name.slice(0, 20)}…` : name}
      </div>
      {rows.length > 0 && (
        <div className="ml-flow-node-params">
          {rows.map(([k, v]) => (
            <label key={k} className="ml-flow-node-param">
              <span className="ml-flow-node-param-k">{k}</span>
              {looksNumericString(v) ? (
                <input
                  type="number"
                  className="ml-flow-node-param-inp"
                  step="any"
                  value={v.trim()}
                  onPointerDown={(e) => e.stopPropagation()}
                  onChange={(e) =>
                    onShaderParamChange?.(id, k, e.target.value)
                  }
                />
              ) : (
                <input
                  type="text"
                  className="ml-flow-node-param-inp"
                  value={v}
                  spellCheck={false}
                  onPointerDown={(e) => e.stopPropagation()}
                  onChange={(e) =>
                    onShaderParamChange?.(id, k, e.target.value)
                  }
                />
              )}
            </label>
          ))}
        </div>
      )}
      <Handle type="source" position={Position.Right} id="out" />
    </div>
  );
}

function PortfolioNode({ data, selected }: NodeProps) {
  const d = data as FlowNodeData;
  const mode = d.params.mode ?? "concat";
  return (
    <div
      className={`ml-flow-node ml-flow-node-portfolio ${selected ? "ml-flow-node-sel" : ""}`}
    >
      {/* Left: many edges may terminate here (single target handle, OTL layer_ids). */}
      <div className="ml-flow-portfolio-lane ml-flow-portfolio-lane-in">
        <Handle
          type="target"
          position={Position.Left}
          id="in"
          className="ml-flow-handle-portfolio-in"
        />
        <span className="ml-flow-portfolio-io-label">in</span>
      </div>
      <div className="ml-flow-portfolio-mid">
        <div className="ml-flow-node-title">Portfolio</div>
        <div className="ml-flow-node-sub">{mode}</div>
      </div>
      {/* Right: single fan-out to output / downstream portfolio. */}
      <div className="ml-flow-portfolio-lane ml-flow-portfolio-lane-out">
        <Handle
          type="source"
          position={Position.Right}
          id="out"
          className="ml-flow-handle-portfolio-out"
        />
        <span className="ml-flow-portfolio-io-label">out</span>
      </div>
    </div>
  );
}

function OutputSinkNode({ data, selected }: NodeProps) {
  const d = data as FlowNodeData;
  const p = d.params.file_path ?? "";
  return (
    <div
      className={`ml-flow-node ml-flow-node-output ${selected ? "ml-flow-node-sel" : ""}`}
    >
      <div className="ml-flow-portfolio-lane ml-flow-portfolio-lane-in ml-flow-output-lane-in">
        <Handle
          type="target"
          position={Position.Left}
          id="in"
          className="ml-flow-handle-portfolio-in"
        />
        <span className="ml-flow-portfolio-io-label">in</span>
      </div>
      <div className="ml-flow-portfolio-mid">
        <div className="ml-flow-node-title">Output</div>
        <div className="ml-flow-node-sub">
          {p.length > 22 ? `${p.slice(0, 20)}…` : p || "sink"}
        </div>
      </div>
    </div>
  );
}

function AnalyticsNode({ data, selected }: NodeProps) {
  const d = data as FlowNodeData;
  const col = d.params.return_column ?? "out_0";
  return (
    <div
      className={`ml-flow-node ml-flow-node-analytics ${selected ? "ml-flow-node-sel" : ""}`}
    >
      <div className="ml-flow-portfolio-lane ml-flow-portfolio-lane-in ml-flow-analytics-lane-in">
        <Handle
          type="target"
          position={Position.Left}
          id="in"
          className="ml-flow-handle-portfolio-in"
        />
        <span className="ml-flow-portfolio-io-label">in</span>
      </div>
      <div className="ml-flow-portfolio-mid">
        <div className="ml-flow-node-title">Analytics</div>
        <div className="ml-flow-node-sub">
          {col.length > 18 ? `${col.slice(0, 16)}…` : col}
        </div>
      </div>
    </div>
  );
}

function isValidConnection(
  conn: Connection | { source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null },
  allNodes: Node[],
): boolean {
  const s = allNodes.find((n) => n.id === conn.source);
  const t = allNodes.find((n) => n.id === conn.target);
  if (!s || !t) return false;
  const sd = s.data as FlowNodeData;
  const td = t.data as FlowNodeData;
  if (sd.graphType === "output_sink" || sd.graphType === "analytics") return false;
  if (td.graphType === "feed") return false;
  const sh = conn.sourceHandle ?? "out";
  const th = conn.targetHandle ?? "in";
  if (sh !== "out" || th !== "in") return false;
  if (sd.graphType === "feed" && td.graphType === "shader") return true;
  if (sd.graphType === "shader" && td.graphType === "shader") return true;
  if (sd.graphType === "shader" && td.graphType === "portfolio") return true;
  if (sd.graphType === "portfolio" && td.graphType === "portfolio") return true;
  if (sd.graphType === "portfolio" && td.graphType === "output_sink") return true;
  if (sd.graphType === "shader" && td.graphType === "output_sink") return true;
  if (sd.graphType === "portfolio" && td.graphType === "analytics") return true;
  if (sd.graphType === "shader" && td.graphType === "analytics") return true;
  return false;
}

export const GraphFlowEditor = forwardRef<GraphEditorHandle, Props>(
  function GraphFlowEditor(props, ref) {
    const {
      onGraphChange,
      onNodeSelect,
      onShaderParamChange,
      getMeta,
      getUniqueFeedId,
      getUniqueShaderId,
      getUniquePortfolioId,
      getUniqueOutputId,
      getUniqueAnalyticsId,
    } = props;

    const nodeTypes = useMemo<NodeTypes>(
      () => ({
        flowFeed: FeedNode,
        flowShader: (p: NodeProps) => (
          <ShaderNode {...p} onShaderParamChange={onShaderParamChange} />
        ),
        flowPortfolio: PortfolioNode,
        flowOutputSink: OutputSinkNode,
        flowAnalytics: AnalyticsNode,
      }),
      [onShaderParamChange],
    );

    const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
    const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
    const posRef = useRef<Map<string, { x: number; y: number }>>(new Map());
    const getMetaRef = useRef(getMeta);
    getMetaRef.current = getMeta;
    const syncingRef = useRef(false);
    const prevSigRef = useRef("");
    const hasSyncedFromParentRef = useRef(false);

    const emitWith = useCallback(
      (n: Node[], e: Edge[]) => {
        if (syncingRef.current) return;
        try {
          const m = flowToParsedManifest(n, e, getMetaRef.current());
          onGraphChange(m);
        } catch (err) {
          console.warn("Graph → manifest compile skipped:", err);
        }
      },
      [onGraphChange],
    );

    useImperativeHandle(
      ref,
      () => ({
        syncFromManifest: (m, selectedId) => {
          hasSyncedFromParentRef.current = true;
          syncingRef.current = true;
          if (!m) {
            prevSigRef.current = "";
            setNodes([]);
            setEdges([]);
            requestAnimationFrame(() => {
              syncingRef.current = false;
            });
            return;
          }
          const doc = parsedManifestToGraphDocument(m);
          const nextNodes = graphDocumentToFlowNodes(doc, posRef.current);
          const nextEdges = graphDocumentToFlowEdges(doc);
          prevSigRef.current = graphTopoSig(nextNodes, nextEdges);
          setNodes(
            nextNodes.map((node) => ({
              ...node,
              selected: selectedId != null && node.id === selectedId,
            })),
          );
          setEdges(nextEdges);
          requestAnimationFrame(() => {
            syncingRef.current = false;
          });
        },
      }),
      [setNodes, setEdges],
    );

    useEffect(() => {
      if (syncingRef.current) return;
      const s = graphTopoSig(nodes, edges);
      if (s === prevSigRef.current) return;
      if (
        !hasSyncedFromParentRef.current &&
        nodes.length === 0 &&
        edges.length === 0
      ) {
        return;
      }
      prevSigRef.current = s;
      emitWith(nodes, edges);
    }, [nodes, edges, emitWith]);

    const onConnect = useCallback(
      (params: Connection) => {
        if (!isValidConnection(params, nodes)) return;
        setEdges((eds) => addEdge({ ...params, animated: true }, eds));
      },
      [nodes, setEdges],
    );

    const onNodeDragStop = useCallback((_: unknown, node: Node) => {
      posRef.current.set(node.id, { ...node.position });
    }, []);

    const onNodesDelete = useCallback((deleted: Node[]) => {
      for (const d of deleted) posRef.current.delete(d.id);
    }, []);

    const addFeed = useCallback(() => {
      const id = getUniqueFeedId();
      const position = { x: 80 + Math.random() * 60, y: 60 + Math.random() * 40 };
      const n: Node = {
        id,
        type: "flowFeed",
        position,
        data: {
          graphType: "feed",
          params: { csv_path: "feed.csv" },
        } satisfies FlowNodeData,
      };
      posRef.current.set(id, position);
      setNodes((ns) => [...ns, n]);
    }, [getUniqueFeedId, setNodes]);

    const addShader = useCallback(() => {
      const id = getUniqueShaderId();
      const position = {
        x: 320 + Math.random() * 60,
        y: 60 + Math.random() * 40,
      };
      const n: Node = {
        id,
        type: "flowShader",
        position,
        data: {
          graphType: "shader",
          params: {
            family: "shader",
            node_type: "surface",
            scope: "global",
            osl_file: "strategy.osl",
          },
        } satisfies FlowNodeData,
      };
      posRef.current.set(id, position);
      setNodes((ns) => [...ns, n]);
    }, [getUniqueShaderId, setNodes]);

    const addPortfolio = useCallback(() => {
      const id = getUniquePortfolioId();
      const position = {
        x: 520 + Math.random() * 60,
        y: 80 + Math.random() * 40,
      };
      const n: Node = {
        id,
        type: "flowPortfolio",
        position,
        data: {
          graphType: "portfolio",
          params: {
            mode: "concat",
            upstream_ids: "",
            artifact_path: "",
            source_key: "otl",
          },
        } satisfies FlowNodeData,
      };
      posRef.current.set(id, position);
      setNodes((ns) => [...ns, n]);
    }, [getUniquePortfolioId, setNodes]);

    const addOutput = useCallback(() => {
      const id = getUniqueOutputId();
      const position = {
        x: 720 + Math.random() * 60,
        y: 80 + Math.random() * 40,
      };
      const n: Node = {
        id,
        type: "flowOutputSink",
        position,
        data: {
          graphType: "output_sink",
          params: {
            file_path: "signals/output.csv",
            source_node: "",
          },
        } satisfies FlowNodeData,
      };
      posRef.current.set(id, position);
      setNodes((ns) => [...ns, n]);
    }, [getUniqueOutputId, setNodes]);

    const addAnalytics = useCallback(() => {
      const id = getUniqueAnalyticsId();
      const position = {
        x: 760 + Math.random() * 60,
        y: 100 + Math.random() * 40,
      };
      const n: Node = {
        id,
        type: "flowAnalytics",
        position,
        data: {
          graphType: "analytics",
          params: {
            source_node: "",
            return_column: "out_0",
            periods_per_year: "252",
            risk_free_annual: "0",
          },
        } satisfies FlowNodeData,
      };
      posRef.current.set(id, position);
      setNodes((ns) => [...ns, n]);
    }, [getUniqueAnalyticsId, setNodes]);

    return (
      <div className="ml-flow-root">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          nodeTypes={nodeTypes}
          connectionMode={ConnectionMode.Strict}
          onNodeDragStop={onNodeDragStop}
          onNodesDelete={onNodesDelete}
          isValidConnection={(c) => isValidConnection(c, nodes)}
          onNodeClick={(_, n) => {
            onNodeSelect(n.id);
          }}
          onPaneClick={() => {
            onNodeSelect(null);
          }}
          fitView
          minZoom={0.2}
          maxZoom={1.5}
          proOptions={{ hideAttribution: true }}
          deleteKeyCode={["Backspace", "Delete"]}
        >
          <Background gap={20} size={1} color="var(--ml-border-subtle)" />
          <Controls className="ml-flow-controls" />
          <MiniMap
            className="ml-flow-minimap"
            maskColor="rgba(0,0,0,0.45)"
            nodeStrokeWidth={2}
          />
          <Panel position="top-left" className="ml-flow-panel">
            <button type="button" className="ml-btn ml-btn-compact" onClick={addFeed}>
              + Feed
            </button>
            <button
              type="button"
              className="ml-btn ml-btn-compact"
              onClick={addShader}
            >
              + Shader
            </button>
            <button
              type="button"
              className="ml-btn ml-btn-compact"
              onClick={addPortfolio}
            >
              + Portfolio
            </button>
            <button type="button" className="ml-btn ml-btn-compact" onClick={addOutput}>
              + Output
            </button>
            <button type="button" className="ml-btn ml-btn-compact" onClick={addAnalytics}>
              + Analytics
            </button>
          </Panel>
        </ReactFlow>
      </div>
    );
  },
);
