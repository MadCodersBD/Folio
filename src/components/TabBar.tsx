import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  AppWindow,
  FolderOpen,
  MonitorCog,
  Moon,
  Plus,
  RefreshCw,
  Sun,
  X,
} from "lucide-react";
import type { TabItem, ThemeMode } from "../types/document";
import { getViewerForDocument } from "../viewers/registry";

interface TabBarProps {
  tabs: TabItem[];
  activeTabId: string | null;
  theme: ThemeMode;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onCloseOtherTabs: (id: string) => void;
  onReloadTab: (id: string) => void;
  onOpenFile: () => void;
  onOpenNewWindow: (filePath: string | null) => void;
  onToggleTheme: () => void;
  onOpenOsSettings: () => void;
}

export function TabBar({
  tabs,
  activeTabId,
  theme,
  onSelectTab,
  onCloseTab,
  onCloseOtherTabs,
  onReloadTab,
  onOpenFile,
  onOpenNewWindow,
  onToggleTheme,
  onOpenOsSettings,
}: TabBarProps) {
  const [menuState, setMenuState] = useState<{
    tabId: string;
    x: number;
    y: number;
  } | null>(null);

  const menuTab = menuState ? tabs.find((t) => t.id === menuState.tabId) : null;

  return (
    <header className="no-print flex items-center h-11 px-2 gap-1 bg-zinc-100/90 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 select-none shrink-0">
      {/* Brand Pill */}
      <button
        type="button"
        onClick={() => onSelectTab("")}
        className="flex items-center gap-1.5 px-2.5 py-1 rounded-md hover:bg-zinc-200/70 dark:hover:bg-zinc-800 text-zinc-900 dark:text-zinc-100 font-semibold text-xs tracking-tight shrink-0 cursor-pointer"
        title="Folio Home"
      >
        <span className="w-4 h-4 rounded bg-indigo-600 text-white inline-flex items-center justify-center text-[10px] font-bold">
          F
        </span>
        <span className="hidden sm:inline">Folio</span>
      </button>

      <div className="h-4 w-px bg-zinc-300 dark:bg-zinc-700 mx-0.5 shrink-0" />

      {/* Tab Strip */}
      <div className="flex items-center flex-1 min-w-0 gap-1 overflow-x-auto no-scrollbar">
        {tabs.map((tab) => {
          const active = tab.id === activeTabId;
          const viewer = getViewerForDocument(tab.document);
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={active}
              onClick={() => onSelectTab(tab.id)}
              onMouseDown={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  onCloseTab(tab.id);
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                setMenuState({ tabId: tab.id, x: e.clientX, y: e.clientY });
              }}
              title={tab.path ?? tab.title}
              className={`group flex items-center gap-2 max-w-[220px] min-w-[110px] h-8 px-2.5 rounded-lg text-xs border transition cursor-pointer shrink-0 ${
                active
                  ? "bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-700/80 text-zinc-900 dark:text-zinc-100 shadow-2xs font-medium"
                  : "bg-transparent border-transparent text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-800/70"
              }`}
            >
              <span
                className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold border leading-none shrink-0 ${viewer.badgeClass}`}
              >
                {viewer.badgeText(tab.document)}
              </span>
              <span className="truncate flex-1">{tab.title}</span>
              {tab.hasExternalUpdate && (
                <span
                  className="w-1.5 h-1.5 rounded-full bg-indigo-500 shrink-0"
                  title="File modified on disk"
                />
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseTab(tab.id);
                }}
                className="p-0.5 rounded hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 opacity-70 group-hover:opacity-100 transition cursor-pointer shrink-0"
                title="Close tab (Ctrl+W)"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}

        <button
          type="button"
          onClick={onOpenFile}
          className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition cursor-pointer shrink-0"
          title="Open file (Ctrl+O)"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {/* Right Utility Controls */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onToggleTheme}
          className="p-1.5 rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition cursor-pointer"
          title={`Theme: ${theme} (click to cycle)`}
        >
          {theme === "dark" ? (
            <Moon className="w-4 h-4" />
          ) : theme === "light" ? (
            <Sun className="w-4 h-4" />
          ) : (
            <Sun className="w-4 h-4 opacity-75" />
          )}
        </button>
        <button
          type="button"
          onClick={onOpenOsSettings}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition cursor-pointer"
          title="Configure Windows / Linux Open With & Default Viewer"
        >
          <MonitorCog className="w-3.5 h-3.5" />
          <span className="hidden md:inline">File Associations</span>
        </button>
      </div>

      {/* Tab Context Menu */}
      {menuState && menuTab && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setMenuState(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setMenuState(null);
            }}
          />
          <div
            style={{ left: menuState.x, top: menuState.y }}
            className="fixed z-50 w-52 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl py-1 text-xs text-zinc-700 dark:text-zinc-200"
          >
            {menuTab.path && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onReloadTab(menuTab.id);
                    setMenuState(null);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer text-left"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Reload from Disk
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void invoke("reveal_in_file_manager", { path: menuTab.path });
                    setMenuState(null);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer text-left"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Reveal in File Manager
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenNewWindow(menuTab.path);
                    setMenuState(null);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer text-left"
                >
                  <AppWindow className="w-3.5 h-3.5" />
                  Open in New Window
                </button>
                <div className="my-1 border-t border-zinc-200 dark:border-zinc-800" />
              </>
            )}
            <button
              type="button"
              onClick={() => {
                onCloseTab(menuTab.id);
                setMenuState(null);
              }}
              className="w-full px-3 py-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer text-left"
            >
              Close Tab
            </button>
            <button
              type="button"
              onClick={() => {
                onCloseOtherTabs(menuTab.id);
                setMenuState(null);
              }}
              className="w-full px-3 py-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer text-left"
            >
              Close Other Tabs
            </button>
          </div>
        </>
      )}
    </header>
  );
}
