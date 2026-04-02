import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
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

type Props = {
  onGraphChange: (m: ParsedManifest) => void;
  onNodeSelect: (id: string | null) => void;
  getMeta: () => Pick<
    ParsedManifest,
    "strategyName" | "version" | "getattributeBindings" | "probeTargets"
  >;
  getUniqueFeedId: () => string;
  getUniqueShaderId: () => string;
};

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

function ShaderNode({ data, selected }: NodeProps) {
  const d = data as FlowNodeData;
  const name = d.params.osl_file ?? "shader.osl";
  return (
    <div
      className={`ml-flow-node ml-flow-node-shader ${selected ? "ml-flow-node-sel" : ""}`}
    >
      <Handle type="target" position={Position.Left} id="in" />
      <div className="ml-flow-node-title">Shader</div>
      <div className="ml-flow-node-sub">
        {name.length > 22 ? `${name.slice(0, 20)}…` : name}
      </div>
      <Handle type="source" position={Position.Right} id="out" />
    </div>
  );
}

const nodeTypes: NodeTypes = {
  flowFeed: FeedNode,
  flowShader: ShaderNode,
};

function isValidConnection(
  conn: Connection | { source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null },
  allNodes: Node[],
): boolean {
  const s = allNodes.find((n) => n.id === conn.source);
  const t = allNodes.find((n) => n.id === conn.target);
  if (!s || !t) return false;
  const sd = s.data as FlowNodeData;
  const td = t.data as FlowNodeData;
  const sh = conn.sourceHandle ?? "out";
  const th = conn.targetHandle ?? "in";
  if (sh !== "out" || th !== "in") return false;
  if (sd.graphType === "feed" && td.graphType === "shader") return true;
  if (sd.graphType === "shader" && td.graphType === "shader") return true;
  return false;
}

export const GraphFlowEditor = forwardRef<GraphEditorHandle, Props>(
  function GraphFlowEditor(props, ref) {
    const {
      onGraphChange,
      onNodeSelect,
      getMeta,
      getUniqueFeedId,
      getUniqueShaderId,
    } = props;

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

    return (
      <div className="ml-flow-root">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          nodeTypes={nodeTypes}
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
          </Panel>
        </ReactFlow>
      </div>
    );
  },
);
