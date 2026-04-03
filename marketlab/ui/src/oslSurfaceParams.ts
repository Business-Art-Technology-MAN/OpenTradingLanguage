/**
 * Extract `surface` / `shader` formal parameters from OSL/OTL source for manifest tuning.
 * Does not run full OSL parsing; handles common declaration shapes and nested parens/strings.
 */

export type OslSurfaceParam = {
  name: string;
  type: string;
  isOutput: boolean;
  /** Raw default expression text (trimmed), empty if none */
  defaultExpr: string;
};

/** Find `surface name (` or `shader name (` and return index of `(` after name, or -1. */
function findSurfaceOpenParen(source: string): number {
  const re = /\b(surface|shader)\s+([A-Za-z_]\w*)\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source)) !== null) {
    const openIdx = m.index + m[0].length - 1;
    if (source[openIdx] === "(") return openIdx;
  }
  return -1;
}

/** Content inside `(...)` starting at `openParenIdx` (must be `(`). */
function extractBalancedParen(source: string, openParenIdx: number): string | null {
  if (source[openParenIdx] !== "(") return null;
  let depth = 0;
  let i = openParenIdx;
  let inStr = false;
  let strQuote = "";
  while (i < source.length) {
    const c = source[i]!;
    if (inStr) {
      if (c === "\\" && i + 1 < source.length) {
        i += 2;
        continue;
      }
      if (c === strQuote) {
        inStr = false;
        strQuote = "";
      }
      i += 1;
      continue;
    }
    if (c === '"' || c === "'") {
      inStr = true;
      strQuote = c;
      i += 1;
      continue;
    }
    if (c === "/" && source[i + 1] === "/") {
      i += 2;
      while (i < source.length && source[i] !== "\n" && source[i] !== "\r") i += 1;
      continue;
    }
    if (c === "/" && source[i + 1] === "*") {
      i += 2;
      while (i < source.length - 1) {
        if (source[i] === "*" && source[i + 1] === "/") {
          i += 2;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (c === "(") depth += 1;
    if (c === ")") {
      depth -= 1;
      if (depth === 0) {
        return source.slice(openParenIdx + 1, i);
      }
    }
    i += 1;
  }
  return null;
}

function stripTrailingMetadata(seg: string): string {
  const t = seg.trim();
  const bi = t.lastIndexOf("[[");
  if (bi === -1) return t;
  return t.slice(0, bi).trim();
}

/** Split `a, b(c,d), "e,f"` at top-level commas (skips `[[ ... ]]` metadata blocks). */
function splitTopLevelCommas(inner: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inStr = false;
  let strQ = "";
  let cur = "";
  let i = 0;
  while (i < inner.length) {
    const c = inner[i]!;
    if (!inStr && c === "[" && inner[i + 1] === "[") {
      const start = i;
      let j = i + 2;
      let foundEnd = false;
      while (j < inner.length - 1) {
        if (inner[j] === "]" && inner[j + 1] === "]") {
          cur += inner.slice(start, j + 2);
          i = j + 2;
          foundEnd = true;
          break;
        }
        j += 1;
      }
      if (!foundEnd) {
        cur += inner.slice(start);
        i = inner.length;
      }
      continue;
    }
    if (inStr) {
      cur += c;
      if (c === "\\" && i + 1 < inner.length) {
        cur += inner[i + 1]!;
        i += 2;
        continue;
      }
      if (c === strQ) {
        inStr = false;
        strQ = "";
      }
      i += 1;
      continue;
    }
    if (c === '"' || c === "'") {
      inStr = true;
      strQ = c;
      cur += c;
      i += 1;
      continue;
    }
    if (c === "/" && inner[i + 1] === "/") {
      cur += c;
      i += 1;
      while (i < inner.length && inner[i] !== "\n") {
        cur += inner[i]!;
        i += 1;
      }
      continue;
    }
    if (c === "(") depth += 1;
    if (c === ")") depth -= 1;
    if (c === "," && depth === 0) {
      parts.push(cur.trim());
      cur = "";
      i += 1;
      continue;
    }
    cur += c;
    i += 1;
  }
  if (cur.trim().length > 0) parts.push(cur.trim());
  return parts;
}

const TYPE_RE =
  /^(output\s+)?(float|int|color|vector|point|normal|string|matrix|void)\s+(\w+)\s*(?:=\s*(.+))?$/s;

function parseOneParam(segment: string): OslSurfaceParam | null {
  const raw = stripTrailingMetadata(segment);
  if (!raw) return null;

  const m = raw.match(TYPE_RE);
  if (!m) return null;
  const isOutput = Boolean(m[1]?.trim());
  const type = m[2]!;
  const name = m[3]!;
  const defaultExpr = (m[4] ?? "").trim() || "";
  return { name, type, isOutput, defaultExpr };
}

/**
 * Parse formal parameters from the first `surface` or `shader` declaration in the file.
 */
export function parseSurfaceParamsFromOsl(source: string): OslSurfaceParam[] {
  const open = findSurfaceOpenParen(source);
  if (open < 0) return [];
  const inner = extractBalancedParen(source, open);
  if (inner == null) return [];
  const parts = splitTopLevelCommas(inner);
  const out: OslSurfaceParam[] = [];
  for (const p of parts) {
    const one = parseOneParam(p);
    if (one) out.push(one);
  }
  return out;
}

/** Merge OSL defaults into manifest params without overwriting existing keys. */
export function mergeOslDefaultsIntoParams(
  existing: Record<string, string>,
  discovered: OslSurfaceParam[],
): { merged: Record<string, string>; addedKeys: string[] } {
  const merged = { ...existing };
  const addedKeys: string[] = [];
  for (const d of discovered) {
    if (d.isOutput) continue;
    if (merged[d.name] !== undefined) continue;
    merged[d.name] = d.defaultExpr.length > 0 ? d.defaultExpr : defaultForType(d.type);
    addedKeys.push(d.name);
  }
  return { merged, addedKeys };
}

function defaultForType(t: string): string {
  switch (t) {
    case "float":
    case "int":
      return "0";
    case "color":
    case "vector":
    case "point":
    case "normal":
      return "0";
    case "string":
      return "";
    default:
      return "";
  }
}
