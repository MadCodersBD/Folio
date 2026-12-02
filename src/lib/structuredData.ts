import { parseAllDocuments } from "yaml";

export type TreeValueType =
  | "object"
  | "array"
  | "string"
  | "number"
  | "boolean"
  | "null"
  | "element";

export interface TreeNode {
  id: string;
  path: string;
  key: string;
  valueType: TreeValueType;
  displayValue: string;
  attributes?: Array<{ name: string; value: string }>;
  children: TreeNode[];
}

export interface FlatTreeRow {
  node: TreeNode;
  depth: number;
  hasChildren: boolean;
  isExpanded: boolean;
  isMatch: boolean;
}

export interface StructuredParseResult {
  root: TreeNode | null;
  error: string | null;
}

function buildValueNode(
  value: unknown,
  key: string,
  path: string,
  id: string
): TreeNode {
  if (value === null || value === undefined) {
    return {
      id,
      path,
      key,
      valueType: "null",
      displayValue: "null",
      children: [],
    };
  }
  if (typeof value === "boolean") {
    return {
      id,
      path,
      key,
      valueType: "boolean",
      displayValue: value ? "true" : "false",
      children: [],
    };
  }
  if (typeof value === "number") {
    return {
      id,
      path,
      key,
      valueType: "number",
      displayValue: Number.isFinite(value) ? String(value) : String(value),
      children: [],
    };
  }
  if (typeof value === "string") {
    return {
      id,
      path,
      key,
      valueType: "string",
      displayValue: value,
      children: [],
    };
  }
  if (Array.isArray(value)) {
    const children = value.map((item, idx) =>
      buildValueNode(item, `[${idx}]`, `${path}[${idx}]`, `${id}.${idx}`)
    );
    return {
      id,
      path,
      key,
      valueType: "array",
      displayValue: `[${value.length} item${value.length === 1 ? "" : "s"}]`,
      children,
    };
  }
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    const children = entries.map(([k, v], idx) => {
      const childPath = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(k)
        ? `${path}.${k}`
        : `${path}[${JSON.stringify(k)}]`;
      return buildValueNode(v, k, childPath, `${id}.${idx}`);
    });
    return {
      id,
      path,
      key,
      valueType: "object",
      displayValue: `{${entries.length} key${entries.length === 1 ? "" : "s"}}`,
      children,
    };
  }
  return {
    id,
    path,
    key,
    valueType: "string",
    displayValue: String(value),
    children: [],
  };
}

export function parseJsonToTree(raw: string): StructuredParseResult {
  try {
    const parsed = JSON.parse(raw);
    return {
      root: buildValueNode(parsed, "root", "$", "root"),
      error: null,
    };
  } catch (err) {
    return {
      root: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function parseYamlToTree(raw: string): StructuredParseResult {
  try {
    const docs = parseAllDocuments(raw);
    const firstError = docs.find((d) => d.errors.length > 0)?.errors[0];
    if (firstError) {
      return {
        root: null,
        error: firstError.message,
      };
    }

    if (docs.length === 0) {
      return {
        root: buildValueNode(null, "root", "$", "root"),
        error: null,
      };
    }

    if (docs.length === 1) {
      return {
        root: buildValueNode(docs[0].toJS(), "root", "$", "root"),
        error: null,
      };
    }

    const children = docs.map((doc, idx) =>
      buildValueNode(
        doc.toJS(),
        `Document ${idx + 1}`,
        `$[${idx}]`,
        `root.${idx}`
      )
    );
    return {
      root: {
        id: "root",
        path: "$",
        key: "documents",
        valueType: "array",
        displayValue: `[${docs.length} documents]`,
        children,
      },
      error: null,
    };
  } catch (err) {
    return {
      root: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function xmlElementToTree(el: Element, path: string, id: string): TreeNode {
  const attributes = Array.from(el.attributes).map((attr) => ({
    name: attr.name,
    value: attr.value,
  }));

  const childElements = Array.from(el.children);
  const directTextParts: string[] = [];
  for (const child of Array.from(el.childNodes)) {
    if (
      child.nodeType === Node.TEXT_NODE ||
      child.nodeType === Node.CDATA_SECTION_NODE
    ) {
      const text = (child.nodeValue ?? "").trim();
      if (text) directTextParts.push(text);
    }
  }
  const directText = directTextParts.join(" ");

  const tagCounts = new Map<string, number>();
  const children: TreeNode[] = childElements.map((child, idx) => {
    const count = tagCounts.get(child.tagName) ?? 0;
    tagCounts.set(child.tagName, count + 1);
    const childPath = `${path}/${child.tagName}[${count}]`;
    return xmlElementToTree(child, childPath, `${id}.${idx}`);
  });

  if (childElements.length > 0 && directText) {
    children.unshift({
      id: `${id}.#text`,
      path: `${path}/#text`,
      key: "#text",
      valueType: "string",
      displayValue: directText,
      children: [],
    });
  }

  return {
    id,
    path,
    key: `<${el.tagName}>`,
    valueType: "element",
    displayValue:
      childElements.length > 0
        ? `(${childElements.length} child${childElements.length === 1 ? "" : "ren"})`
        : directText,
    attributes: attributes.length > 0 ? attributes : undefined,
    children,
  };
}

export function parseXmlToTree(raw: string): StructuredParseResult {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(raw, "application/xml");
    const parseErr =
      doc.querySelector("parsererror") ??
      doc.getElementsByTagName("parsererror")[0];

    if (parseErr) {
      return {
        root: null,
        error: (parseErr.textContent ?? "Invalid XML document").trim(),
      };
    }

    if (!doc.documentElement) {
      return {
        root: null,
        error: "XML document has no root element",
      };
    }

    return {
      root: xmlElementToTree(
        doc.documentElement,
        `/${doc.documentElement.tagName}`,
        "root"
      ),
      error: null,
    };
  } catch (err) {
    return {
      root: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function collectInitialExpandedIds(
  root: TreeNode,
  maxDepth = 2,
  maxNodes = 200
): Set<string> {
  const expanded = new Set<string>();
  const queue: Array<{ node: TreeNode; depth: number }> = [{ node: root, depth: 0 }];
  let visited = 0;

  while (queue.length > 0 && visited < maxNodes) {
    const { node, depth } = queue.shift()!;
    visited++;
    if (node.children.length > 0 && depth < maxDepth) {
      expanded.add(node.id);
      for (const child of node.children) {
        queue.push({ node: child, depth: depth + 1 });
      }
    }
  }

  return expanded;
}

export function collectAllExpandableIds(root: TreeNode): Set<string> {
  const expanded = new Set<string>();
  const stack: TreeNode[] = [root];
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node.children.length > 0) {
      expanded.add(node.id);
      for (const child of node.children) {
        stack.push(child);
      }
    }
  }
  return expanded;
}

function nodeMatchesQuery(node: TreeNode, needle: string): boolean {
  if (node.key.toLowerCase().includes(needle)) return true;
  if (node.displayValue.toLowerCase().includes(needle)) return true;
  if (
    node.attributes?.some(
      (a) =>
        a.name.toLowerCase().includes(needle) ||
        a.value.toLowerCase().includes(needle)
    )
  ) {
    return true;
  }
  return false;
}

export function flattenTree(
  root: TreeNode,
  expandedIds: Set<string>,
  filterQuery = ""
): FlatTreeRow[] {
  const needle = filterQuery.trim().toLowerCase();
  const rows: FlatTreeRow[] = [];

  if (!needle) {
    const walk = (node: TreeNode, depth: number) => {
      const hasChildren = node.children.length > 0;
      const isExpanded = hasChildren && expandedIds.has(node.id);
      rows.push({
        node,
        depth,
        hasChildren,
        isExpanded,
        isMatch: false,
      });
      if (isExpanded) {
        for (const child of node.children) {
          walk(child, depth + 1);
        }
      }
    };
    walk(root, 0);
    return rows;
  }

  const walkFiltered = (node: TreeNode, depth: number): FlatTreeRow[] => {
    const selfMatch = nodeMatchesQuery(node, needle);
    const matchingChildRows: FlatTreeRow[] = [];
    for (const child of node.children) {
      const childRows = walkFiltered(child, depth + 1);
      if (childRows.length > 0) {
        matchingChildRows.push(...childRows);
      }
    }
    if (!selfMatch && matchingChildRows.length === 0) {
      return [];
    }
    const hasChildren = node.children.length > 0;
    const isExpanded = hasChildren && matchingChildRows.length > 0;
    return [
      {
        node,
        depth,
        hasChildren,
        isExpanded,
        isMatch: selfMatch,
      },
      ...matchingChildRows,
    ];
  };

  return walkFiltered(root, 0);
}

export function sortAndFilterRows(
  rows: string[][],
  _headers: string[],
  filterQuery: string,
  filterColumn: number | "all",
  sortCol: number | null,
  sortDir: "asc" | "desc" | null
): { rowIndices: number[] } {
  const needle = filterQuery.trim().toLowerCase();
  const indices: number[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!needle) {
      indices.push(i);
      continue;
    }
    if (filterColumn === "all") {
      if (row.some((cell) => cell.toLowerCase().includes(needle))) {
        indices.push(i);
      }
    } else {
      const cell = row[filterColumn] ?? "";
      if (cell.toLowerCase().includes(needle)) {
        indices.push(i);
      }
    }
  }

  if (sortCol !== null && sortDir !== null) {
    const dir = sortDir === "asc" ? 1 : -1;
    indices.sort((aIdx, bIdx) => {
      const aRaw = (rows[aIdx][sortCol] ?? "").trim();
      const bRaw = (rows[bIdx][sortCol] ?? "").trim();

      if (!aRaw && !bRaw) return 0;
      if (!aRaw) return 1;
      if (!bRaw) return -1;

      const aNum = Number(aRaw);
      const bNum = Number(bRaw);
      if (Number.isFinite(aNum) && Number.isFinite(bNum)) {
        return (aNum - bNum) * dir;
      }

      return aRaw.localeCompare(bRaw, undefined, { sensitivity: "base" }) * dir;
    });
  }

  return { rowIndices: indices };
}

function escapeCsvCell(value: string, delimiter = ","): string {
  if (
    value.includes('"') ||
    value.includes("\n") ||
    value.includes("\r") ||
    value.includes(delimiter)
  ) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function formatRowsAsCsv(
  headers: string[],
  rows: string[][],
  delimiter = ","
): string {
  const lines = [
    headers.map((h) => escapeCsvCell(h, delimiter)).join(delimiter),
    ...rows.map((row) =>
      row.map((cell) => escapeCsvCell(cell, delimiter)).join(delimiter)
    ),
  ];
  return lines.join("\n");
}
