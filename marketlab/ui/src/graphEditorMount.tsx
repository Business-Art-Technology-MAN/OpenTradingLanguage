import { createRef } from "react";
import { createRoot } from "react-dom/client";
import { ReactFlowProvider } from "@xyflow/react";
import { GraphFlowEditor } from "./GraphFlowEditor";
import type { GraphEditorHandle } from "./graphEditorTypes";
import type { ParsedManifest } from "./manifest";

export type { GraphEditorHandle };

export type GraphMountCallbacks = {
  onGraphChange: (m: ParsedManifest) => void;
  onNodeSelect: (id: string | null) => void;
  /** Update manifest shader node.params from inline graph controls (non-reserved keys). */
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

export type GraphEditorMountApi = GraphEditorHandle;

export function mountGraphFlowEditor(
  container: HTMLElement,
  callbacks: GraphMountCallbacks,
): GraphEditorMountApi {
  const ref = createRef<GraphEditorHandle>();
  const root = createRoot(container);
  root.render(
    <ReactFlowProvider>
      <GraphFlowEditor ref={ref} {...callbacks} />
    </ReactFlowProvider>,
  );
  return {
    syncFromManifest: (m, sel) => {
      ref.current?.syncFromManifest(m, sel);
    },
  };
}
