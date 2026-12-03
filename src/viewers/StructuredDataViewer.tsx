import { useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import hljs from "highlight.js";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  ChevronsDownUp,
  ChevronsUpDown,
  ListTree,
  Printer,
  Search,
  Table as TableIcon,
  X,
} from "lucide-react";
import {
  collectAllExpandableIds,
  collectInitialExpandedIds,
  flattenTree,
  formatRowsAsCsv,
  parseJsonToTree,
  parseXmlToTree,
  parseYamlToTree,
  sortAndFilterRows,
  type TreeValueType,
} from "../lib/structuredData";
import type { StructuredDataDocument } from "../types/document";
import type { ViewerProps } from "./registry";

const MAX_HIGHLIGHT_BYTES = 500 * 1024;

function valueColorClass(type: TreeValueType): string {
  switch (type) {
    case "string":
      return "text-emerald-700 dark:text-emerald-400";
    case "number":
      return "text-sky-700 dark:text-sky-400";
    case "boolean":
      return "text-amber-700 dark:text-amber-400";
    case "null":
      return "text-zinc-400 dark:text-zinc-500 italic";
    default:
      return "text-zinc-500 dark:text-zinc-400";
  }
}

export function StructuredDataViewer({
  document: doc,
  zoom,
  searchQuery,
}: ViewerProps<StructuredDataDocument>) {
  const isTabular = doc.format === "csv" || doc.format === "tsv";

  const parsedTree = useMemo(() => {
    if (isTabular) return { root: null, error: null };
    if (doc.format === "json") return parseJsonToTree(doc.raw);
    if (doc.format === "yaml") return parseYamlToTree(doc.raw);
    return parseXmlToTree(doc.raw);
  }, [doc.format, doc.raw, isTabular]);

  const effectiveError = doc.parse_error ?? parsedTree.error;

  const [viewMode, setViewMode] = useState<"primary" | "raw">(
    isTabular || parsedTree.root ? "primary" : "raw"
  );
  const [prettyJson, setPrettyJson] = useState(Boolean(doc.pretty_raw));
  const [localFilter, setLocalFilter] = useState("");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() =>
    parsedTree.root ? collectInitialExpandedIds(parsedTree.root, 2, 200) : new Set()
  );
  const [filterColumn, setFilterColumn] = useState<number | "all">("all");
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc" | null>(null);
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);

  const treeScrollRef = useRef<HTMLDivElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const rawScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setViewMode(isTabular || parsedTree.root ? "primary" : "raw");
    setPrettyJson(Boolean(doc.pretty_raw));
    setExpandedIds(
      parsedTree.root ? collectInitialExpandedIds(parsedTree.root, 2, 200) : new Set()
    );
    setFilterColumn("all");
    setSortCol(null);
    setSortDir(null);
  }, [doc, isTabular, parsedTree.root]);

  const effectiveFilter = localFilter || searchQuery;

  const flatRows = useMemo(() => {
    if (!parsedTree.root || isTabular) return [];
    return flattenTree(parsedTree.root, expandedIds, effectiveFilter);
  }, [parsedTree.root, isTabular, expandedIds, effectiveFilter]);

  const treeVirtualizer = useVirtualizer({
    count: flatRows.length,
    getScrollElement: () => treeScrollRef.current,
    estimateSize: () => 28,
    overscan: 14,
  });

  const { rowIndices } = useMemo(() => {
    if (!doc.table) return { rowIndices: [] };
    return sortAndFilterRows(
      doc.table.rows,
      doc.table.headers,
      effectiveFilter,
      filterColumn,
      sortCol,
      sortDir
    );
  }, [doc.table, effectiveFilter, filterColumn, sortCol, sortDir]);

  const tableVirtualizer = useVirtualizer({
    count: rowIndices.length,
    getScrollElement: () => tableScrollRef.current,
    estimateSize: () => 32,
    overscan: 16,
  });

  const rawText = useMemo(() => {
    if (doc.format === "json" && prettyJson && doc.pretty_raw) {
      return doc.pretty_raw;
    }
    return doc.raw;
  }, [doc.format, doc.pretty_raw, doc.raw, prettyJson]);

  const highlightedHtml = useMemo(() => {
    if (viewMode !== "raw" || isTabular || rawText.length > MAX_HIGHLIGHT_BYTES) {
      return null;
    }
    const lang =
      doc.format === "json" ? "json" : doc.format === "yaml" ? "yaml" : "xml";
    try {
      return hljs.highlight(rawText, { language: lang }).value;
    } catch {
      return null;
    }
  }, [viewMode, isTabular, rawText, doc.format]);

  const rawLines = useMemo(() => {
    if (viewMode !== "raw" || highlightedHtml !== null) return [];
    return rawText.split(/\r?\n/);
  }, [viewMode, highlightedHtml, rawText]);

  const rawVirtualizer = useVirtualizer({
    count: rawLines.length,
    getScrollElement: () => rawScrollRef.current,
    estimateSize: () => 22,
    overscan: 20,
  });

  const notifyCopy = (label: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedNotice(label);
    setTimeout(() => setCopiedNotice(null), 1500);
  };

  const toggleNode = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSortHeader = (colIdx: number) => {
    if (sortCol !== colIdx) {
      setSortCol(colIdx);
      setSortDir("asc");
    } else if (sortDir === "asc") {
      setSortDir("desc");
    } else {
      setSortCol(null);
      setSortDir(null);
    }
  };

  const tableVirtualItems = tableVirtualizer.getVirtualItems();
  const tablePaddingTop = tableVirtualItems[0]?.start ?? 0;
  const tablePaddingBottom =
    tableVirtualItems.length > 0
      ? tableVirtualizer.getTotalSize() -
        tableVirtualItems[tableVirtualItems.length - 1].end
      : 0;

  return (
    <div className="flex flex-col h-full bg-white dark:bg-zinc-950">
      {/* Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 shrink-0">
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg p-0.5 bg-zinc-200/70 dark:bg-zinc-800">
            <button
              type="button"
              disabled={!isTabular && !parsedTree.root}
              onClick={() => setViewMode("primary")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer disabled:opacity-40 ${
                viewMode === "primary"
                  ? "bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
              }`}
            >
              {isTabular ? (
                <>
                  <TableIcon className="w-3.5 h-3.5" />
                  Table
                </>
              ) : (
                <>
                  <ListTree className="w-3.5 h-3.5" />
                  Tree
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setViewMode("raw")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                viewMode === "raw"
                  ? "bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              Raw Source
            </button>
          </div>

          {!isTabular && viewMode === "primary" && parsedTree.root && (
            <>
              <button
                type="button"
                onClick={() =>
                  setExpandedIds(collectAllExpandableIds(parsedTree.root!))
                }
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <ChevronsUpDown className="w-3.5 h-3.5" />
                Expand All
              </button>
              <button
                type="button"
                onClick={() => setExpandedIds(new Set(["root"]))}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <ChevronsDownUp className="w-3.5 h-3.5" />
                Collapse All
              </button>
            </>
          )}

          {doc.format === "json" && viewMode === "raw" && doc.pretty_raw && (
            <button
              type="button"
              onClick={() => setPrettyJson((p) => !p)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium border transition cursor-pointer ${
                prettyJson
                  ? "bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-950/60 dark:border-indigo-800 dark:text-indigo-300"
                  : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300"
              }`}
            >
              {prettyJson ? "Pretty Printed" : "Original"}
            </button>
          )}

          {/* Filter Input */}
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2 pointer-events-none" />
            <input
              type="text"
              value={localFilter}
              onChange={(e) => setLocalFilter(e.target.value)}
              placeholder={isTabular ? "Filter rows..." : "Filter keys or values..."}
              className="w-44 sm:w-56 pl-7 pr-6 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
            {localFilter && (
              <button
                type="button"
                onClick={() => setLocalFilter("")}
                className="absolute right-1.5 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {isTabular && doc.table && viewMode === "primary" && (
            <select
              value={filterColumn === "all" ? "all" : String(filterColumn)}
              onChange={(e) =>
                setFilterColumn(
                  e.target.value === "all" ? "all" : Number(e.target.value)
                )
              }
              className="px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer"
            >
              <option value="all">All Columns</option>
              {doc.table.headers.map((h, idx) => (
                <option key={idx} value={idx}>
                  {h}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          {copiedNotice && (
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
              <Check className="w-3.5 h-3.5" />
              {copiedNotice}
            </span>
          )}
          {isTabular && doc.table ? (
            <span className="hidden md:inline">
              {rowIndices.length.toLocaleString()} / {doc.table.total_rows.toLocaleString()} rows ·{" "}
              {doc.table.total_columns} cols
            </span>
          ) : (
            <span className="hidden md:inline">
              {doc.line_count.toLocaleString()} lines
            </span>
          )}

          {isTabular && doc.table && (
            <button
              type="button"
              onClick={() => {
                const filtered = rowIndices.map((idx) => doc.table!.rows[idx]);
                notifyCopy(
                  "Copied CSV",
                  formatRowsAsCsv(doc.table!.headers, filtered, doc.table!.delimiter)
                );
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy Filtered
            </button>
          )}

          <button
            type="button"
            onClick={() => notifyCopy("Copied raw source", rawText)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            title="Print (Ctrl+P)"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Parse Error Banner */}
      {effectiveError && (
        <div className="no-print flex items-center gap-2 px-4 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200 shrink-0">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span className="font-mono truncate" title={effectiveError}>
            Parse warning: {effectiveError}
          </span>
        </div>
      )}

      {/* Viewport */}
      {viewMode === "primary" && !isTabular && parsedTree.root ? (
        <div
          ref={treeScrollRef}
          className="flex-1 min-h-0 overflow-auto p-3 font-mono"
          style={{ fontSize: `${(13 * zoom) / 100}px` }}
        >
          {flatRows.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-400 font-sans">
              No matching keys or values.
            </div>
          ) : (
            <div
              style={{
                height: `${treeVirtualizer.getTotalSize()}px`,
                position: "relative",
                width: "100%",
              }}
            >
              {treeVirtualizer.getVirtualItems().map((vRow) => {
                const row = flatRows[vRow.index];
                const { node, depth, hasChildren, isExpanded, isMatch } = row;
                return (
                  <div
                    key={node.id}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      height: `${vRow.size}px`,
                      transform: `translateY(${vRow.start}px)`,
                      paddingLeft: `${depth * 18 + 8}px`,
                    }}
                    className={`group flex items-center gap-1.5 pr-3 rounded ${
                      isMatch
                        ? "bg-amber-100/70 dark:bg-amber-900/30"
                        : "hover:bg-zinc-100/80 dark:hover:bg-zinc-800/40"
                    }`}
                  >
                    {hasChildren ? (
                      <button
                        type="button"
                        onClick={() => toggleNode(node.id)}
                        className="w-4 h-4 inline-flex items-center justify-center rounded hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-500 cursor-pointer shrink-0"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                      </button>
                    ) : (
                      <span className="w-4 shrink-0" />
                    )}

                    <span className="font-semibold text-indigo-700 dark:text-indigo-300 shrink-0">
                      {node.key}
                    </span>

                    {node.attributes && (
                      <span className="inline-flex items-center gap-1 shrink-0">
                        {node.attributes.map((attr, idx) => (
                          <span
                            key={idx}
                            className="px-1.5 py-0.2 rounded text-[11px] bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700"
                          >
                            @{attr.name}=&quot;{attr.value}&quot;
                          </span>
                        ))}
                      </span>
                    )}

                    <span className="text-zinc-400 shrink-0">:</span>

                    <span className={`truncate ${valueColorClass(node.valueType)}`}>
                      {node.valueType === "string"
                        ? JSON.stringify(node.displayValue)
                        : node.displayValue}
                    </span>

                    <div className="ml-auto hidden group-hover:flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => notifyCopy("Copied path", node.path)}
                        className="px-1.5 py-0.5 rounded text-[10px] font-sans bg-zinc-200/80 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 cursor-pointer"
                      >
                        Path
                      </button>
                      <button
                        type="button"
                        onClick={() => notifyCopy("Copied value", node.displayValue)}
                        className="px-1.5 py-0.5 rounded text-[10px] font-sans bg-zinc-200/80 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 cursor-pointer"
                      >
                        Value
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : viewMode === "primary" && isTabular && doc.table ? (
        <div
          ref={tableScrollRef}
          className="flex-1 min-h-0 overflow-auto"
          style={{ fontSize: `${(12.5 * zoom) / 100}px` }}
        >
          {doc.table.total_columns === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-400">
              Empty tabular file.
            </div>
          ) : (
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-zinc-100 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  <th className="w-14 px-3 py-2 text-[11px] font-mono font-medium text-zinc-400 dark:text-zinc-500 border-r border-zinc-200 dark:border-zinc-800 text-right select-none">
                    #
                  </th>
                  {doc.table.headers.map((header, colIdx) => (
                    <th
                      key={colIdx}
                      onClick={() => handleSortHeader(colIdx)}
                      className="px-3 py-2 font-semibold text-zinc-700 dark:text-zinc-200 border-r border-zinc-200 dark:border-zinc-800 whitespace-nowrap cursor-pointer hover:bg-zinc-200/60 dark:hover:bg-zinc-800 select-none"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {header}
                        {sortCol === colIdx && sortDir === "asc" ? (
                          <ArrowUp className="w-3 h-3 text-indigo-500" />
                        ) : sortCol === colIdx && sortDir === "desc" ? (
                          <ArrowDown className="w-3 h-3 text-indigo-500" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-30" />
                        )}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tablePaddingTop > 0 && (
                  <tr>
                    <td
                      colSpan={doc.table.total_columns + 1}
                      style={{ height: `${tablePaddingTop}px`, padding: 0 }}
                    />
                  </tr>
                )}
                {tableVirtualItems.map((vRow) => {
                  const rowIdx = rowIndices[vRow.index];
                  const row = doc.table!.rows[rowIdx];
                  return (
                    <tr
                      key={rowIdx}
                      style={{ height: `${vRow.size}px` }}
                      className={`border-b border-zinc-100 dark:border-zinc-900 ${
                        vRow.index % 2 === 1
                          ? "bg-zinc-50/50 dark:bg-zinc-900/30"
                          : ""
                      } hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20`}
                    >
                      <td className="px-3 py-1 font-mono text-[11px] text-zinc-400 dark:text-zinc-500 border-r border-zinc-100 dark:border-zinc-900 text-right select-none">
                        {rowIdx + 1}
                      </td>
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          onClick={() => notifyCopy("Copied cell", cell)}
                          title={cell}
                          className="px-3 py-1 font-mono text-zinc-800 dark:text-zinc-200 border-r border-zinc-100 dark:border-zinc-900 max-w-[320px] truncate cursor-pointer"
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  );
                })}
                {tablePaddingBottom > 0 && (
                  <tr>
                    <td
                      colSpan={doc.table.total_columns + 1}
                      style={{ height: `${tablePaddingBottom}px`, padding: 0 }}
                    />
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <div
          ref={rawScrollRef}
          className="flex-1 min-h-0 overflow-auto p-4 print-full"
          style={{ fontSize: `${(13 * zoom) / 100}px` }}
        >
          {highlightedHtml !== null ? (
            <pre className="rounded-xl border border-zinc-800 bg-[#0f172a] text-slate-200 p-4 font-mono text-[13px] leading-6 overflow-x-auto">
              <code
                className="hljs"
                dangerouslySetInnerHTML={{ __html: highlightedHtml }}
              />
            </pre>
          ) : (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 font-mono text-[13px] leading-6">
              <div
                style={{
                  height: `${rawVirtualizer.getTotalSize()}px`,
                  position: "relative",
                  width: "100%",
                }}
              >
                {rawVirtualizer.getVirtualItems().map((vRow) => (
                  <div
                    key={vRow.index}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      height: `${vRow.size}px`,
                      transform: `translateY(${vRow.start}px)`,
                    }}
                    className="flex px-3 hover:bg-zinc-100/70 dark:hover:bg-zinc-800/40"
                  >
                    <span className="w-12 shrink-0 select-none text-right pr-4 text-zinc-400 dark:text-zinc-600">
                      {vRow.index + 1}
                    </span>
                    <span className="whitespace-pre text-zinc-800 dark:text-zinc-200">
                      {rawLines[vRow.index] || " "}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
