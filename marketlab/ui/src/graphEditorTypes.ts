import type { ParsedManifest } from "./manifest";

export type GraphEditorHandle = {
  syncFromManifest: (m: ParsedManifest | null, selectedId: string | null) => void;
};
