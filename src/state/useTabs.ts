import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import type {
  AttachmentPreviewResponse,
  OpenedFileResponse,
  TabItem,
  ThemeMode,
} from "../types/document";

const RECENT_FILES_KEY = "folio.recent_files.v1";
const THEME_KEY = "folio.theme.v1";
const MAX_RECENT = 15;

function loadRecentFiles(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_FILES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function saveRecentFiles(list: string[]) {
  try {
    localStorage.setItem(RECENT_FILES_KEY, JSON.stringify(list.slice(0, MAX_RECENT)));
  } catch {
    // ignore storage errors
  }
}

function loadTheme(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    if (raw === "light" || raw === "dark" || raw === "system") return raw;
  } catch {
    // ignore
  }
  return "system";
}

function makeTabId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function useTabs() {
  const [tabs, setTabs] = useState<TabItem[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [recentFiles, setRecentFiles] = useState<string[]>(loadRecentFiles);
  const [theme, setThemeState] = useState<ThemeMode>(loadTheme);
  const [zoom, setZoom] = useState<number>(100);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Sync Tailwind dark class
  useEffect(() => {
    const apply = (mode: ThemeMode) => {
      const prefersDark =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-color-scheme: dark)").matches;
      const isDark = mode === "dark" || (mode === "system" && prefersDark);
      document.documentElement.classList.toggle("dark", isDark);
    };
    apply(theme);

    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const listener = () => {
      if (theme === "system") apply("system");
    };
    mq?.addEventListener("change", listener);
    return () => mq?.removeEventListener("change", listener);
  }, [theme]);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  const recordRecent = useCallback((path: string) => {
    setRecentFiles((prev) => {
      const next = [path, ...prev.filter((p) => p.toLowerCase() !== path.toLowerCase())].slice(
        0,
        MAX_RECENT
      );
      saveRecentFiles(next);
      return next;
    });
  }, []);

  const openPath = useCallback(
    async (filePath: string) => {
      setErrorBanner(null);
      try {
        const res = await invoke<OpenedFileResponse>("open_file", { path: filePath });
        void invoke("watch_file", { path: filePath }).catch(() => {});
        recordRecent(filePath);

        setTabs((prev) => {
          const existing = prev.find(
            (t) => t.path && t.path.toLowerCase() === filePath.toLowerCase()
          );
          if (existing) {
            setActiveTabId(existing.id);
            return prev.map((t) =>
              t.id === existing.id
                ? {
                    ...t,
                    title: res.title,
                    fileSize: res.file_size,
                    modifiedMs: res.modified_ms,
                    formatId: res.format_id,
                    document: res.document,
                    hasExternalUpdate: false,
                  }
                : t
            );
          }

          const newTab: TabItem = {
            id: makeTabId(),
            path: res.path,
            title: res.title,
            fileSize: res.file_size,
            modifiedMs: res.modified_ms,
            formatId: res.format_id,
            document: res.document,
            hasExternalUpdate: false,
          };
          setActiveTabId(newTab.id);
          return [...prev, newTab];
        });
      } catch (err) {
        setErrorBanner(String(err));
      }
    },
    [recordRecent]
  );

  const openPaths = useCallback(
    async (paths: string[]) => {
      for (const p of paths) {
        if (p) await openPath(p);
      }
    },
    [openPath]
  );

  const openAttachmentPreview = useCallback(async (attachmentId: string) => {
    setErrorBanner(null);
    try {
      const preview = await invoke<AttachmentPreviewResponse>("open_attachment_in_tab", {
        attachmentId,
      });

      const newTab: TabItem =
        preview.preview_kind === "document"
          ? {
              id: makeTabId(),
              path: null,
              title: preview.response.title,
              fileSize: preview.response.file_size,
              modifiedMs: null,
              formatId: preview.response.format_id,
              document: preview.response.document,
              hasExternalUpdate: false,
            }
          : {
              id: makeTabId(),
              path: null,
              title: preview.title,
              fileSize: preview.file_size,
              modifiedMs: null,
              formatId: "image",
              document: {
                kind: "image_preview",
                mime_type: preview.mime_type,
                data_uri: preview.data_uri,
              },
              hasExternalUpdate: false,
            };

      setTabs((prev) => [...prev, newTab]);
      setActiveTabId(newTab.id);
    } catch (err) {
      setErrorBanner(String(err));
    }
  }, []);

  const openFilePicker = useCallback(async () => {
    const selected = await openFileDialog({
      multiple: true,
      filters: [
        {
          name: "Supported Files",
          extensions: [
            "md",
            "markdown",
            "mdown",
            "mkd",
            "eml",
            "msg",
            "mbox",
            "mbx",
            "json",
            "yaml",
            "yml",
            "xml",
            "csv",
            "tsv",
            "txt",
            "log",
          ],
        },
        { name: "Markdown", extensions: ["md", "markdown", "mdown", "mkd"] },
        { name: "Email & Mailbox (.eml, .msg, .mbox)", extensions: ["eml", "msg", "mbox", "mbx"] },
        { name: "Structured Data (.json, .yaml, .xml, .csv, .tsv)", extensions: ["json", "yaml", "yml", "xml", "csv", "tsv"] },
        { name: "Plain Text & Logs (.txt, .log)", extensions: ["txt", "log"] },
        { name: "All Files", extensions: ["*"] },
      ],
    });
    if (!selected) return;
    const paths = Array.isArray(selected) ? selected : [selected];
    await openPaths(paths);
  }, [openPaths]);

  const reloadTab = useCallback(async (tabId: string) => {
    const target = tabs.find((t) => t.id === tabId);
    if (!target?.path) return;
    await openPath(target.path);
  }, [tabs, openPath]);

  const closeTab = useCallback(
    (tabId: string) => {
      setTabs((prev) => {
        const idx = prev.findIndex((t) => t.id === tabId);
        if (idx === -1) return prev;
        const closing = prev[idx];
        const next = prev.filter((t) => t.id !== tabId);

        if (closing.path && !next.some((t) => t.path === closing.path)) {
          void invoke("unwatch_file", { path: closing.path }).catch(() => {});
        }

        if (activeTabId === tabId) {
          const fallback = next[Math.min(idx, next.length - 1)] ?? null;
          setActiveTabId(fallback ? fallback.id : null);
        }
        return next;
      });
    },
    [activeTabId]
  );

  const closeOtherTabs = useCallback((keepTabId: string) => {
    setTabs((prev) => {
      const kept = prev.find((t) => t.id === keepTabId);
      if (!kept) return prev;
      for (const t of prev) {
        if (t.id !== keepTabId && t.path && t.path !== kept.path) {
          void invoke("unwatch_file", { path: t.path }).catch(() => {});
        }
      }
      setActiveTabId(kept.id);
      return [kept];
    });
  }, []);

  const cycleTab = useCallback(
    (direction: 1 | -1) => {
      if (tabs.length < 2 || !activeTabId) return;
      const idx = tabs.findIndex((t) => t.id === activeTabId);
      if (idx === -1) return;
      const nextIdx = (idx + direction + tabs.length) % tabs.length;
      setActiveTabId(tabs[nextIdx].id);
    },
    [tabs, activeTabId]
  );

  const clearRecentFiles = useCallback(() => {
    setRecentFiles([]);
    saveRecentFiles([]);
  }, []);

  // Cold-start pending files, query ?open= param, warm single-instance events, file-changed, and drag-drop
  useEffect(() => {
    let unlistenOpen: (() => void) | undefined;
    let unlistenChanged: (() => void) | undefined;
    let unlistenDrag: (() => void) | undefined;

    const params = new URLSearchParams(window.location.search);
    const openParam = params.get("open");
    if (openParam) {
      void openPath(openParam);
    } else {
      void invoke<string[]>("take_pending_files")
        .then((files) => {
          if (files.length > 0) return openPaths(files);
        })
        .catch(() => {});
    }

    void listen<string[]>("open-files", (event) => {
      if (Array.isArray(event.payload) && event.payload.length > 0) {
        void openPaths(event.payload);
      }
    }).then((fn) => {
      unlistenOpen = fn;
    });

    void listen<{ path: string }>("file-changed", (event) => {
      const changedPath = event.payload?.path;
      if (!changedPath) return;
      setTabs((prev) =>
        prev.map((t) =>
          t.path && t.path.toLowerCase() === changedPath.toLowerCase()
            ? { ...t, hasExternalUpdate: true }
            : t
        )
      );
    }).then((fn) => {
      unlistenChanged = fn;
    });

    void getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type === "over" || event.payload.type === "enter") {
          setIsDragging(true);
        } else if (event.payload.type === "leave") {
          setIsDragging(false);
        } else if (event.payload.type === "drop") {
          setIsDragging(false);
          if (event.payload.paths?.length) {
            void openPaths(event.payload.paths);
          }
        }
      })
      .then((fn) => {
        unlistenDrag = fn;
      })
      .catch(() => {});

    return () => {
      unlistenOpen?.();
      unlistenChanged?.();
      unlistenDrag?.();
    };
  }, [openPath, openPaths]);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? null;

  return {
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
    openPaths,
    openFilePicker,
    openAttachmentPreview,
    reloadTab,
    closeTab,
    closeOtherTabs,
    cycleTab,
  };
}
