import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  AlertCircle,
  Check,
  Copy,
  Regex,
  Search,
  Tag,
  WrapText,
  X,
} from "lucide-react";
import {
  buildLineMatcher,
  detectLogLevel,
  splitHighlightSegments,
  type LogLevel,
} from "../lib/logParser";
import type {
  FilteredTextResponse,
  PlainTextDocument,
  TextChunkResponse,
} from "../types/document";
import type { ViewerProps } from "./registry";

const CHUNK_SIZE = 1000;

interface DisplayRow {
  lineNumber: number;
  text: string;
  loading?: boolean;
}

const LEVEL_STYLES: Record<
  LogLevel,
  { badge: string; rowTint: string; label: string }
> = {
  error: {
    label: "ERROR",
    badge:
      "bg-red-100 text-red-700 border-red-200 dark:bg-red-950/70 dark:text-red-300 dark:border-red-800/70",
    rowTint: "bg-red-50/40 dark:bg-red-950/15",
  },
  warn: {
    label: "WARN",
    badge:
      "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800/70",
    rowTint: "bg-amber-50/35 dark:bg-amber-950/10",
  },
  info: {
    label: "INFO",
    badge:
      "bg-sky-100 text-sky-700 border-sky-200 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-800/70",
    rowTint: "",
  },
  debug: {
    label: "DEBUG",
    badge:
      "bg-zinc-100 text-zinc-600 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700",
    rowTint: "",
  },
};

export function PlainTextViewer({
  document: doc,
  zoom,
  searchQuery,
}: ViewerProps<PlainTextDocument>) {
  const [localQuery, setLocalQuery] = useState("");
  const [isRegex, setIsRegex] = useState(false);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [selectedLevels, setSelectedLevels] = useState<Set<LogLevel>>(
    () => new Set()
  );
  const [wrapLines, setWrapLines] = useState(false);
  const [showBadges, setShowBadges] = useState(doc.is_log);
  const [copied, setCopied] = useState(false);

  const [chunkVersion, setChunkVersion] = useState(0);
  const [filteredResult, setFilteredResult] =
    useState<FilteredTextResponse | null>(null);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [filtering, setFiltering] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const chunkCacheRef = useRef<Map<number, string[]>>(new Map());
  const inFlightRef = useRef<Set<number>>(new Set());

  // Seed initial chunks and reset state when document changes
  useEffect(() => {
    const cache = new Map<number, string[]>();
    if (doc.is_chunked) {
      for (let start = 0; start < doc.lines.length; start += CHUNK_SIZE) {
        cache.set(start, doc.lines.slice(start, start + CHUNK_SIZE));
      }
    }
    chunkCacheRef.current = cache;
    inFlightRef.current = new Set();
    setChunkVersion((v) => v + 1);
    setFilteredResult(null);
    setFilterError(null);
    setShowBadges(doc.is_log);
    setSelectedLevels(new Set());
  }, [doc]);

  const effectiveQuery = localQuery || searchQuery;
  const hasActiveFilter =
    effectiveQuery.length > 0 || selectedLevels.size > 0;

  const matcher = useMemo(
    () => buildLineMatcher(effectiveQuery, isRegex, caseSensitive),
    [effectiveQuery, isRegex, caseSensitive]
  );

  // Non-chunked synchronous filtering
  const nonChunkedRows: DisplayRow[] = useMemo(() => {
    if (doc.is_chunked) return [];
    const rows: DisplayRow[] = [];
    for (let i = 0; i < doc.lines.length; i++) {
      const text = doc.lines[i];
      if (selectedLevels.size > 0) {
        const lvl = detectLogLevel(text);
        if (!lvl || !selectedLevels.has(lvl)) continue;
      }
      if (effectiveQuery && !matcher.error && !matcher.test(text)) {
        continue;
      }
      rows.push({ lineNumber: i + 1, text });
    }
    return rows;
  }, [doc.is_chunked, doc.lines, selectedLevels, effectiveQuery, matcher]);

  // Chunked backend filtering (debounced)
  useEffect(() => {
    if (!doc.is_chunked || !doc.file_id) return;
    if (!hasActiveFilter) {
      setFilteredResult(null);
      setFilterError(null);
      setFiltering(false);
      return;
    }
    if (matcher.error) {
      setFilterError(matcher.error);
      return;
    }

    let cancelled = false;
    setFiltering(true);
    setFilterError(null);

    const timer = setTimeout(() => {
      void invoke<FilteredTextResponse>("filter_text_file", {
        fileId: doc.file_id,
        query: effectiveQuery,
        isRegex,
        caseSensitive,
        levels: Array.from(selectedLevels),
        maxMatches: 5000,
      })
        .then((res) => {
          if (cancelled) return;
          setFilteredResult(res);
          setFiltering(false);
        })
        .catch((err) => {
          if (cancelled) return;
          setFilterError(String(err));
          setFiltering(false);
        });
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    doc.is_chunked,
    doc.file_id,
    hasActiveFilter,
    effectiveQuery,
    isRegex,
    caseSensitive,
    selectedLevels,
    matcher.error,
  ]);

  const rowCount = doc.is_chunked
    ? hasActiveFilter
      ? filteredResult?.matches.length ?? 0
      : doc.total_lines
    : nonChunkedRows.length;

  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 22,
    overscan: 20,
  });

  const virtualItems = virtualizer.getVirtualItems();

  // On-demand chunk fetching for unfiltered chunked mode
  useEffect(() => {
    if (!doc.is_chunked || !doc.file_id || hasActiveFilter) return;
    if (virtualItems.length === 0) return;

    const first = virtualItems[0].index;
    const last = virtualItems[virtualItems.length - 1].index;
    const firstChunk = Math.floor(first / CHUNK_SIZE) * CHUNK_SIZE;
    const lastChunk = Math.floor(last / CHUNK_SIZE) * CHUNK_SIZE;

    for (
      let start = firstChunk;
      start <= lastChunk;
      start += CHUNK_SIZE
    ) {
      if (
        chunkCacheRef.current.has(start) ||
        inFlightRef.current.has(start)
      ) {
        continue;
      }
      inFlightRef.current.add(start);
      void invoke<TextChunkResponse>("read_text_chunk", {
        fileId: doc.file_id,
        startLine: start,
        lineCount: CHUNK_SIZE,
      })
        .then((res) => {
          inFlightRef.current.delete(start);
          chunkCacheRef.current.set(start, res.lines);
          setChunkVersion((v) => v + 1);
        })
        .catch(() => {
          inFlightRef.current.delete(start);
        });
    }
  }, [doc.is_chunked, doc.file_id, hasActiveFilter, virtualItems, chunkVersion]);

  const getRow = (index: number): DisplayRow => {
    if (!doc.is_chunked) {
      return nonChunkedRows[index];
    }
    if (hasActiveFilter) {
      const m = filteredResult?.matches[index];
      return m
        ? { lineNumber: m.line_number, text: m.text }
        : { lineNumber: index + 1, text: "", loading: true };
    }
    const chunkStart = Math.floor(index / CHUNK_SIZE) * CHUNK_SIZE;
    const chunk = chunkCacheRef.current.get(chunkStart);
    if (!chunk) {
      return { lineNumber: index + 1, text: "", loading: true };
    }
    return {
      lineNumber: index + 1,
      text: chunk[index - chunkStart] ?? "",
    };
  };

  const toggleLevel = (lvl: LogLevel) => {
    setSelectedLevels((prev) => {
      const next = new Set(prev);
      if (next.has(lvl)) next.delete(lvl);
      else next.add(lvl);
      return next;
    });
  };

  const handleCopyVisible = () => {
    const text = doc.is_chunked
      ? hasActiveFilter
        ? (filteredResult?.matches ?? []).map((m) => m.text).join("\n")
        : doc.lines.join("\n")
      : nonChunkedRows.map((r) => r.text).join("\n");
    void navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const totalLogHits =
    doc.log_counts.error +
    doc.log_counts.warn +
    doc.log_counts.info +
    doc.log_counts.debug;
  const showLogControls = doc.is_log || totalLogHits > 0;
  const activeError = matcher.error ?? filterError;

  return (
    <div className="flex flex-col h-full bg-white dark:bg-zinc-950">
      {/* Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Filter input */}
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2 pointer-events-none" />
            <input
              type="text"
              value={localQuery}
              onChange={(e) => setLocalQuery(e.target.value)}
              placeholder="Filter lines..."
              className="w-48 sm:w-60 pl-7 pr-6 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
            {localQuery && (
              <button
                type="button"
                onClick={() => setLocalQuery("")}
                className="absolute right-1.5 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsRegex((r) => !r)}
            title="Use Regular Expression"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-mono border transition cursor-pointer ${
              isRegex
                ? "bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-950/60 dark:border-indigo-800 dark:text-indigo-300"
                : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            }`}
          >
            <Regex className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setCaseSensitive((c) => !c)}
            title="Match Case"
            className={`px-2 py-1 rounded-md text-xs font-mono font-semibold border transition cursor-pointer ${
              caseSensitive
                ? "bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-950/60 dark:border-indigo-800 dark:text-indigo-300"
                : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            }`}
          >
            Aa
          </button>

          {activeError && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-[11px] text-red-700 dark:text-red-300">
              <AlertCircle className="w-3 h-3" />
              {activeError}
            </span>
          )}

          {/* Log level filter pills */}
          {showLogControls && (
            <div className="flex items-center gap-1 pl-1 border-l border-zinc-200 dark:border-zinc-700">
              {(["error", "warn", "info", "debug"] as LogLevel[]).map((lvl) => {
                const count = doc.log_counts[lvl];
                const active = selectedLevels.has(lvl);
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => toggleLevel(lvl)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold border transition cursor-pointer ${
                      active
                        ? `${LEVEL_STYLES[lvl].badge} ring-1 ring-indigo-500`
                        : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    }`}
                  >
                    <span>{LEVEL_STYLES[lvl].label}</span>
                    <span className="opacity-75">{count.toLocaleString()}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
          {doc.is_chunked && (
            <span className="px-2 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-800 text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
              Streamed
            </span>
          )}
          {filtering && <span className="text-[11px] text-indigo-500">Filtering...</span>}
          {filteredResult?.truncated && (
            <span className="text-[11px] text-amber-600 dark:text-amber-400">
              Showing first {filteredResult.matches.length.toLocaleString()} of{" "}
              {filteredResult.total_matches.toLocaleString()}
            </span>
          )}
          <span className="hidden sm:inline">
            {rowCount.toLocaleString()} / {doc.total_lines.toLocaleString()} lines
          </span>

          <button
            type="button"
            onClick={() => setWrapLines((w) => !w)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border transition cursor-pointer ${
              wrapLines
                ? "bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-950/60 dark:border-indigo-800 dark:text-indigo-300"
                : "border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            }`}
            title="Toggle Word Wrap"
          >
            <WrapText className="w-3.5 h-3.5" />
            Wrap
          </button>

          {showLogControls && (
            <button
              type="button"
              onClick={() => setShowBadges((b) => !b)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border transition cursor-pointer ${
                showBadges
                  ? "bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-950/60 dark:border-indigo-800 dark:text-indigo-300"
                  : "border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              }`}
              title="Toggle Log Level Badges"
            >
              <Tag className="w-3.5 h-3.5" />
              Badges
            </button>
          )}

          <button
            type="button"
            onClick={handleCopyVisible}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>

      {/* Virtualized Line Viewport */}
      <div
        ref={scrollRef}
        className="flex-1 min-h-0 overflow-auto font-mono print-full"
        style={{ fontSize: `${(13 * zoom) / 100}px`, lineHeight: "22px" }}
      >
        {rowCount === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-400 font-sans">
            {filtering ? "Searching file..." : "No lines match the current filter."}
          </div>
        ) : (
          <div
            style={{
              height: `${virtualizer.getTotalSize()}px`,
              position: "relative",
              width: "100%",
            }}
          >
            {virtualItems.map((vRow) => {
              const row = getRow(vRow.index);
              const level =
                showBadges && !row.loading ? detectLogLevel(row.text) : null;
              const ranges =
                effectiveQuery && !matcher.error && !row.loading
                  ? matcher.findRanges(row.text)
                  : [];
              const segments = splitHighlightSegments(row.text, ranges);

              return (
                <div
                  key={vRow.key}
                  data-index={vRow.index}
                  ref={wrapLines ? virtualizer.measureElement : undefined}
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    minHeight: wrapLines ? "22px" : undefined,
                    height: wrapLines ? undefined : `${vRow.size}px`,
                    transform: `translateY(${vRow.start}px)`,
                  }}
                  className={`flex items-start px-3 ${
                    level ? LEVEL_STYLES[level].rowTint : ""
                  } hover:bg-zinc-100/80 dark:hover:bg-zinc-800/40`}
                >
                  <span className="w-14 shrink-0 select-none text-right pr-3 text-zinc-400 dark:text-zinc-600">
                    {row.lineNumber}
                  </span>

                  {showBadges && (
                    <span className="w-16 shrink-0 pt-[2px] pr-2 select-none">
                      {level && (
                        <span
                          className={`inline-block px-1.5 py-0 rounded text-[10px] leading-4 font-semibold border ${LEVEL_STYLES[level].badge}`}
                        >
                          {LEVEL_STYLES[level].label}
                        </span>
                      )}
                    </span>
                  )}

                  <span
                    className={`flex-1 min-w-0 text-zinc-800 dark:text-zinc-200 ${
                      wrapLines ? "whitespace-pre-wrap break-words" : "whitespace-pre"
                    }`}
                  >
                    {row.loading ? (
                      <span className="text-zinc-400 italic">Loading...</span>
                    ) : row.text.length === 0 ? (
                      " "
                    ) : (
                      segments.map((seg, i) =>
                        seg.highlight ? (
                          <mark
                            key={i}
                            className="bg-amber-300/70 dark:bg-amber-500/40 text-inherit rounded-xs px-0.5"
                          >
                            {seg.text}
                          </mark>
                        ) : (
                          <span key={i}>{seg.text}</span>
                        )
                      )
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
