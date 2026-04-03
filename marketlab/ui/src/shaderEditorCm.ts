/**
 * OSL/OTL shader editor — CodeMirror 6 with C++-style highlighting (closest to OSL syntax).
 */
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { cpp } from "@codemirror/lang-cpp";
import { Compartment, EditorState } from "@codemirror/state";
import { oneDark } from "@codemirror/theme-one-dark";
import {
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLine,
  keymap,
  lineNumbers,
  placeholder,
} from "@codemirror/view";

const readOnlyComp = new Compartment();

export type ShaderEditorCallbacks = {
  onDocChanged: () => void;
  onSave: () => void;
};

export function createShaderEditor(
  parent: HTMLElement,
  opts: ShaderEditorCallbacks,
): EditorView {
  return new EditorView({
    parent,
    state: EditorState.create({
      doc: "",
      extensions: [
        readOnlyComp.of(EditorState.readOnly.of(false)),
        lineNumbers(),
        highlightActiveLine(),
        drawSelection(),
        dropCursor(),
        history(),
        cpp(),
        EditorView.lineWrapping,
        placeholder(
          "Browse to open an .osl / .otl file, or type here and set the path above before Save.",
        ),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) opts.onDocChanged();
        }),
        keymap.of([
          ...defaultKeymap,
          ...historyKeymap,
          indentWithTab,
          {
            key: "Mod-s",
            run: () => {
              opts.onSave();
              return true;
            },
          },
        ]),
        // Dark theme; C/C++-like token colors from lang-cpp
        oneDark,
        EditorView.theme({
          "&": {
            height: "100%",
            minHeight: "160px",
            fontSize: "11px",
          },
          ".cm-scroller": {
            fontFamily:
              'var(--ml-font-mono, "SF Mono", Consolas, "Liberation Mono", monospace)',
          },
          ".cm-gutters": {
            backgroundColor: "var(--ml-bg-deep, #282c34)",
            borderRight: "1px solid var(--ml-border-subtle, #1e1e1e)",
          },
          ".cm-activeLineGutter": {
            backgroundColor: "transparent",
          },
        }),
      ],
    }),
  });
}

export function getShaderText(view: EditorView): string {
  return view.state.doc.toString();
}

export function setShaderText(view: EditorView, text: string): void {
  view.dispatch({
    changes: { from: 0, to: view.state.doc.length, insert: text },
  });
}

export function setShaderReadOnly(view: EditorView, ro: boolean): void {
  view.dispatch({
    effects: readOnlyComp.reconfigure(EditorState.readOnly.of(ro)),
  });
}
