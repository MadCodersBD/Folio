import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AlertCircle, RefreshCw, X, ZoomIn, ZoomOut } from "lucide-react";
import { useTabs } from "../state/useTabs";
import { getViewerForDocument } from "../viewers/registry";
import { FindBar } from "./FindBar";
import { OsIntegrationModal } from "./OsIntegrationModal";
import { TabBar } from "./TabBar";
import { WelcomeScreen } from "./WelcomeScreen";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AppShell() {
  const {
    tabs,
    activeTab,
    activeTabId,
    setActiveTabId,
    recentFiles,
    clearRecentFiles,
    theme,
    setTheme,
    zoom,
    setZoom,
    errorBanner,
    setErrorBanner,
    isDragging,
    openPath,
    openFilePicker,
    openAttachmentPreview,
    reloadTab,
    closeTab,
    closeOtherTabs,
    cycleTab,
  } = useTabs();

  const [osModalOpen, setOsModalOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;

      const key = e.key.toLowerCase();
      if (key === "o") {
        e.preventDefault();
        void openFilePicker();
      } else if (key === "w" && activeTabId) {
        e.preventDefault();
        closeTab(activeTabId);
      } else if (key === "n" && e.shiftKey) {
        e.preventDefault();
        void invoke("open_new_window", { filePath: null });
      } else if (key === "f") {
        e.preventDefault();
        setFindOpen(true);
      } else if (key === "p" && activeTab) {
        e.preventDefault();
        window.print();
      } else if (key === "r" && activeTab?.path) {
        e.preventDefault();
        void reloadTab(activeTab.id);
      } else if (e.key === "Tab") {
        e.preventDefault();
        cycleTab(e.shiftKey ? -1 : 1);
      } else if (e.key === "=" || e.key === "+") {
        e.preventDefault();
        setZoom((z) => Math.min(150, z + 10));
      } else if (e.key === "-") {
        e.preventDefault();
        setZoom((z) => Math.max(80, z - 10));
      } else if (e.key === "0") {
        e.preventDefault();
        setZoom(100);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeTab, activeTabId, closeTab, cycleTab, openFilePicker, reloadTab, setZoom]);

  const toggleTheme = () => {
    const order = ["system", "light", "dark"] as const;
    const next = order[(order.indexOf(theme) + 1) % order.length];
    setTheme(next);
  };

  const activeViewer = activeTab ? getViewerForDocument(activeTab.document) : null;
  const ActiveViewerComponent = activeViewer?.component ?? null;

  return (
    <div className="relative flex flex-col h-screen w-screen overflow-hidden bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      <TabBar
        tabs={tabs}
        activeTabId={activeTabId}
        theme={theme}
        onSelectTab={(id) => setActiveTabId(id || null)}
        onCloseTab={closeTab}
        onCloseOtherTabs={closeOtherTabs}
        onReloadTab={(id) => void reloadTab(id)}
        onOpenFile={() => void openFilePicker()}
        onOpenNewWindow={(path) => void invoke("open_new_window", { filePath: path })}
        onToggleTheme={toggleTheme}
        onOpenOsSettings={() => setOsModalOpen(true)}
      />

      {/* Error Banner */}
      {errorBanner && (
        <div className="no-print flex items-center justify-between gap-3 px-4 py-2 bg-red-50 dark:bg-red-950/50 border-b border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
            <span className="truncate">{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="p-0.5 rounded hover:bg-red-100 dark:hover:bg-red-900 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* External File Modification Banner */}
      {activeTab?.hasExternalUpdate && (
        <div className="no-print flex items-center justify-between gap-3 px-4 py-1.5 bg-indigo-50 dark:bg-indigo-950/40 border-b border-indigo-200 dark:border-indigo-900 text-xs text-indigo-800 dark:text-indigo-200 shrink-0">
          <span>This file was modified on disk.</span>
          <button
            type="button"
            onClick={() => void reloadTab(activeTab.id)}
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white font-medium cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Reload
          </button>
        </div>
      )}

      {/* Main Viewer Viewport */}
      <main className="flex-1 min-h-0 overflow-hidden print-full">
        {activeTab && ActiveViewerComponent ? (
          <ActiveViewerComponent
            key={activeTab.id}
            document={activeTab.document}
            filePath={activeTab.path}
            zoom={zoom}
            searchQuery={searchQuery}
            onPreviewAttachment={(id) => void openAttachmentPreview(id)}
          />
        ) : (
          <WelcomeScreen
            recentFiles={recentFiles}
            onOpenFilePicker={() => void openFilePicker()}
            onOpenRecent={(path) => void openPath(path)}
            onClearRecent={clearRecentFiles}
            onOpenOsSettings={() => setOsModalOpen(true)}
          />
        )}
      </main>

      {/* Status Bar */}
      {activeTab && (
        <footer className="no-print flex items-center justify-between px-4 h-7 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-medium text-zinc-700 dark:text-zinc-300 uppercase">
              {activeTab.formatId}
            </span>
            <span className="truncate font-mono" title={activeTab.path ?? "Embedded preview"}>
              {activeTab.path ?? "Embedded attachment preview"}
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span>{formatFileSize(activeTab.fileSize)}</span>
            {activeTab.document.kind === "markdown" && (
              <span>{activeTab.document.encoding}</span>
            )}
            {activeTab.document.kind === "mailbox" && (
              <span>{activeTab.document.total_messages.toLocaleString()} messages</span>
            )}
            {activeTab.document.kind === "structured_data" && (
              <>
                {activeTab.document.table && (
                  <span>
                    {activeTab.document.table.total_rows.toLocaleString()} rows ×{" "}
                    {activeTab.document.table.total_columns} cols
                  </span>
                )}
                <span>{activeTab.document.encoding}</span>
              </>
            )}
            {activeTab.document.kind === "plain_text" && (
              <>
                <span>{activeTab.document.total_lines.toLocaleString()} lines</span>
                {activeTab.document.is_chunked && <span>Chunked</span>}
                <span>{activeTab.document.encoding}</span>
              </>
            )}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(80, z - 10))}
                className="p-0.5 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                title="Zoom Out (Ctrl+-)"
              >
                <ZoomOut className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(100)}
                className="w-9 text-center hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                title="Reset Zoom (Ctrl+0)"
              >
                {zoom}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(150, z + 10))}
                className="p-0.5 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                title="Zoom In (Ctrl+=)"
              >
                <ZoomIn className="w-3 h-3" />
              </button>
            </div>
          </div>
        </footer>
      )}

      {/* Drag & Drop Overlay */}
      {isDragging && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-indigo-600/15 backdrop-blur-[2px] border-4 border-dashed border-indigo-500 pointer-events-none">
          <div className="px-6 py-4 rounded-2xl bg-white dark:bg-zinc-900 shadow-2xl border border-indigo-200 dark:border-indigo-800 text-sm font-semibold text-indigo-700 dark:text-indigo-300">
            Drop file(s) to open in Folio
          </div>
        </div>
      )}

      <FindBar
        open={findOpen}
        query={searchQuery}
        onChange={setSearchQuery}
        onClose={() => {
          setFindOpen(false);
          setSearchQuery("");
        }}
      />

      <OsIntegrationModal
        open={osModalOpen}
        onClose={() => setOsModalOpen(false)}
      />
    </div>
  );
}
