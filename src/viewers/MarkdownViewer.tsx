import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  Check,
  Code2,
  Copy,
  Eye,
  ListTree,
  Printer,
  Tag,
} from "lucide-react";
import type { MarkdownDocument } from "../types/document";
import { renderMarkdownToHtml } from "../lib/markdown";
import type { ViewerProps } from "./registry";

interface AssetData {
  mime_type: string;
  data_uri: string;
}

export function MarkdownViewer({
  document: doc,
  filePath,
  zoom,
  searchQuery,
}: ViewerProps<MarkdownDocument>) {
  const [viewMode, setViewMode] = useState<"rendered" | "raw">("rendered");
  const [showToc, setShowToc] = useState(doc.toc.length >= 2);
  const [showFrontmatter, setShowFrontmatter] = useState(false);
  const [renderedHtml, setRenderedHtml] = useState<string>("");
  const [copiedRaw, setCopiedRaw] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setShowToc(doc.toc.length >= 2);
  }, [doc]);

  useEffect(() => {
    let cancelled = false;
    void renderMarkdownToHtml(doc.body).then((html) => {
      if (!cancelled) setRenderedHtml(html);
    });
    return () => {
      cancelled = true;
    };
  }, [doc.body]);

  // Resolve relative local images and inject Copy buttons onto code fences
  useEffect(() => {
    const container = contentRef.current;
    if (!container || viewMode !== "rendered") return;

    if (filePath) {
      const imgs = container.querySelectorAll<HTMLImageElement>("img[src]");
      for (const img of imgs) {
        const src = img.getAttribute("src") ?? "";
        if (
          !src ||
          src.startsWith("http://") ||
          src.startsWith("https://") ||
          src.startsWith("data:") ||
          src.startsWith("blob:")
        ) {
          continue;
        }
        void invoke<AssetData>("read_local_asset", {
          docPath: filePath,
          relativePath: src,
        })
          .then((asset) => {
            img.src = asset.data_uri;
          })
          .catch(() => {
            // Keep broken image indicator if file missing or blocked
          });
      }
    }

    // Add Copy button to <pre> code blocks
    const pres = container.querySelectorAll("pre");
    for (const pre of pres) {
      if (pre.querySelector(".folio-copy-code")) continue;
      const btn = window.document.createElement("button");
      btn.type = "button";
      btn.className =
        "folio-copy-code no-print absolute top-2 right-2 px-2 py-1 rounded text-[11px] font-medium bg-zinc-800/80 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition cursor-pointer";
      btn.textContent = "Copy";
      btn.onclick = () => {
        const code = pre.querySelector("code")?.textContent ?? pre.textContent ?? "";
        void navigator.clipboard.writeText(code);
        btn.textContent = "Copied";
        setTimeout(() => {
          btn.textContent = "Copy";
        }, 1400);
      };
      pre.appendChild(btn);
    }
  }, [renderedHtml, filePath, viewMode]);

  // Highlight simple search matches in rendered view when searchQuery is non-empty
  const rawLines = useMemo(() => doc.raw.split(/\r?\n/), [doc.raw]);

  const handleLinkClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const anchor = (e.target as HTMLElement).closest("a");
    if (!anchor) return;
    const href = anchor.getAttribute("href");
    if (!href) return;

    if (href.startsWith("#")) {
      e.preventDefault();
      const targetId = decodeURIComponent(href.slice(1));
      const el = contentRef.current?.querySelector(`[id="${CSS.escape(targetId)}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }

    if (
      href.startsWith("http://") ||
      href.startsWith("https://") ||
      href.startsWith("mailto:")
    ) {
      e.preventDefault();
      void openUrl(href);
    }
  };

  const handleCopyAll = async () => {
    await navigator.clipboard.writeText(doc.raw);
    setCopiedRaw(true);
    setTimeout(() => setCopiedRaw(false), 1500);
  };

  const scrollToHeading = (slug: string) => {
    const el = contentRef.current?.querySelector(`[id="${CSS.escape(slug)}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const matchCount = useMemo(() => {
    if (!searchQuery.trim()) return 0;
    const needle = searchQuery.toLowerCase();
    const hay = doc.raw.toLowerCase();
    let count = 0;
    let idx = 0;
    while ((idx = hay.indexOf(needle, idx)) !== -1) {
      count++;
      idx += needle.length;
    }
    return count;
  }, [doc.raw, searchQuery]);

  return (
    <div className="flex flex-col h-full bg-white dark:bg-zinc-950">
      {/* Toolbar */}
      <div className="no-print flex items-center justify-between px-4 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 shrink-0">
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg p-0.5 bg-zinc-200/70 dark:bg-zinc-800">
            <button
              type="button"
              onClick={() => setViewMode("rendered")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                viewMode === "rendered"
                  ? "bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              Rendered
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

          {doc.toc.length > 0 && viewMode === "rendered" && (
            <button
              type="button"
              onClick={() => setShowToc((s) => !s)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition cursor-pointer ${
                showToc
                  ? "bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-950/60 dark:border-indigo-800 dark:text-indigo-300"
                  : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              }`}
            >
              <ListTree className="w-3.5 h-3.5" />
              Outline ({doc.toc.length})
            </button>
          )}

          {doc.frontmatter.length > 0 && (
            <button
              type="button"
              onClick={() => setShowFrontmatter((s) => !s)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition cursor-pointer ${
                showFrontmatter
                  ? "bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-950/60 dark:border-indigo-800 dark:text-indigo-300"
                  : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              }`}
            >
              <Tag className="w-3.5 h-3.5" />
              Metadata ({doc.frontmatter.length})
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          {searchQuery.trim() && (
            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200 font-medium">
              {matchCount} match{matchCount === 1 ? "" : "es"}
            </span>
          )}
          <span className="hidden sm:inline">
            {doc.word_count.toLocaleString()} words · {doc.line_count.toLocaleString()} lines
          </span>
          <button
            type="button"
            onClick={handleCopyAll}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition cursor-pointer"
          >
            {copiedRaw ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedRaw ? "Copied" : "Copy"}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition cursor-pointer"
            title="Print or Save as PDF (Ctrl+P)"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex flex-1 min-h-0 overflow-hidden print-full">
        {/* Table of Contents Sidebar */}
        {viewMode === "rendered" && showToc && doc.toc.length > 0 && (
          <aside className="no-print w-64 shrink-0 border-r border-zinc-200 dark:border-zinc-800 overflow-y-auto p-4 bg-zinc-50/40 dark:bg-zinc-900/30">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500 mb-3">
              Contents
            </div>
            <nav className="space-y-1">
              {doc.toc.map((heading) => (
                <button
                  key={heading.slug}
                  type="button"
                  onClick={() => scrollToHeading(heading.slug)}
                  style={{ paddingLeft: `${(heading.level - 1) * 12 + 8}px` }}
                  className="w-full text-left py-1 pr-2 rounded text-[13px] text-zinc-600 dark:text-zinc-300 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 truncate transition cursor-pointer"
                  title={heading.text}
                >
                  {heading.text}
                </button>
              ))}
            </nav>
          </aside>
        )}

        {/* Document Scroll Pane */}
        <div className="flex-1 overflow-y-auto px-6 py-8 print-full">
          {viewMode === "rendered" ? (
            <div
              className="mx-auto max-w-[780px] print-full"
              style={{ fontSize: `${zoom}%` }}
            >
              {showFrontmatter && doc.frontmatter.length > 0 && (
                <div className="mb-6 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 overflow-hidden">
                  <div className="px-4 py-2 text-xs font-semibold uppercase tracking-wider text-zinc-500 border-b border-zinc-200 dark:border-zinc-800">
                    Frontmatter
                  </div>
                  <dl className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70 text-sm">
                    {doc.frontmatter.map((entry, idx) => (
                      <div key={idx} className="grid grid-cols-3 gap-4 px-4 py-2">
                        <dt className="font-medium text-zinc-500 dark:text-zinc-400 truncate">
                          {entry.key}
                        </dt>
                        <dd className="col-span-2 text-zinc-900 dark:text-zinc-100 font-mono text-xs break-all">
                          {entry.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}

              <div
                ref={contentRef}
                onClick={handleLinkClick}
                className="folio-prose"
                dangerouslySetInnerHTML={{ __html: renderedHtml }}
              />
            </div>
          ) : (
            <div className="mx-auto max-w-5xl rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 overflow-hidden">
              <div className="font-mono text-[13px] leading-6 overflow-x-auto py-3">
                {rawLines.map((line, i) => {
                  const isMatch =
                    searchQuery.trim() &&
                    line.toLowerCase().includes(searchQuery.toLowerCase());
                  return (
                    <div
                      key={i}
                      className={`flex px-4 ${
                        isMatch ? "bg-amber-200/40 dark:bg-amber-900/30" : "hover:bg-zinc-100/70 dark:hover:bg-zinc-800/40"
                      }`}
                    >
                      <span className="w-12 shrink-0 select-none text-right pr-4 text-zinc-400 dark:text-zinc-600">
                        {i + 1}
                      </span>
                      <span className="whitespace-pre text-zinc-800 dark:text-zinc-200">
                        {line || " "}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
