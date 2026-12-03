import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  CheckCircle2,
  ExternalLink,
  MonitorCog,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import type { OsIntegrationStatus } from "../types/document";

interface OsIntegrationModalProps {
  open: boolean;
  onClose: () => void;
}

export function OsIntegrationModal({ open, onClose }: OsIntegrationModalProps) {
  const [status, setStatus] = useState<OsIntegrationStatus | null>(null);
  const [selectedExts, setSelectedExts] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadStatus = async () => {
    try {
      const s = await invoke<OsIntegrationStatus>("get_os_integration_status");
      setStatus(s);
      const active = s.extensions
        .filter((e) => e.registered_open_with)
        .map((e) => e.ext);
      setSelectedExts(
        new Set(active.length > 0 ? active : s.extensions.map((e) => e.ext))
      );
    } catch (err) {
      setFeedback(String(err));
    }
  };

  useEffect(() => {
    if (open) {
      setFeedback(null);
      void loadStatus();
    }
  }, [open]);

  if (!open) return null;

  const toggleExt = (ext: string) => {
    setSelectedExts((prev) => {
      const next = new Set(prev);
      if (next.has(ext)) next.delete(ext);
      else next.add(ext);
      return next;
    });
  };

  const handleRegister = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const next = await invoke<OsIntegrationStatus>("apply_os_integration", {
        extensions: Array.from(selectedExts),
      });
      setStatus(next);
      setFeedback("Registered Folio in OS 'Open With' and Default Apps.");
    } catch (err) {
      setFeedback(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleUnregister = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const next = await invoke<OsIntegrationStatus>("remove_os_integration");
      setStatus(next);
      setFeedback("Removed Folio OS file association entries.");
    } catch (err) {
      setFeedback(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSetDefault = async (ext: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      const msg = await invoke<string>("set_os_default_for_extension", { ext });
      setFeedback(msg);
      await loadStatus();
    } catch (err) {
      setFeedback(String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[1px] p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <MonitorCog className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                OS File Associations & Default Viewer
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Platform: <span className="capitalize font-medium">{status?.platform ?? "..."}</span> · Per-user registration (no admin/sudo required)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
          {status && (
            <div className="rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-3 text-xs text-zinc-600 dark:text-zinc-300 space-y-1">
              <p>{status.guidance}</p>
              <p className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500 truncate" title={status.exe_path}>
                Executable: {status.exe_path}
              </p>
            </div>
          )}

          <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
            {status && status.extensions.length > 0 && (
              <div className="flex items-center justify-between px-3 py-2 bg-zinc-50/70 dark:bg-zinc-950/70 border-b border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-500 dark:text-zinc-400">
                <span>{selectedExts.size} of {status.extensions.length} selected</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedExts(new Set(status.extensions.map((e) => e.ext)))}
                    className="text-indigo-600 dark:text-indigo-400 hover:underline font-medium cursor-pointer"
                  >
                    Select All
                  </button>
                  <span>·</span>
                  <button
                    type="button"
                    onClick={() => setSelectedExts(new Set())}
                    className="text-zinc-600 dark:text-zinc-400 hover:underline font-medium cursor-pointer"
                  >
                    Select None
                  </button>
                </div>
              </div>
            )}
            <table className="w-full text-xs">
              <thead className="bg-zinc-50 dark:bg-zinc-950 text-zinc-500 dark:text-zinc-400 border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  <th className="py-2 px-3 text-left font-medium">Open With</th>
                  <th className="py-2 px-3 text-left font-medium">Extension</th>
                  <th className="py-2 px-3 text-left font-medium">Type</th>
                  <th className="py-2 px-3 text-left font-medium">Status</th>
                  <th className="py-2 px-3 text-right font-medium">Default</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {status?.extensions.map((item) => (
                  <tr key={item.ext} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30">
                    <td className="py-2.5 px-3">
                      <input
                        type="checkbox"
                        checked={selectedExts.has(item.ext)}
                        onChange={() => toggleExt(item.ext)}
                        className="rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                      .{item.ext}
                    </td>
                    <td className="py-2.5 px-3 text-zinc-600 dark:text-zinc-300">
                      {item.display_name}
                    </td>
                    <td className="py-2.5 px-3">
                      {item.registered_open_with ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          In Open With
                        </span>
                      ) : (
                        <span className="text-zinc-400">Not registered</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {item.is_default ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 font-medium">
                          Default
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleSetDefault(item.ext)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 cursor-pointer"
                        >
                          {status.can_set_default_directly ? (
                            "Set Default"
                          ) : (
                            <>
                              Default Apps <ExternalLink className="w-3 h-3" />
                            </>
                          )}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {feedback && (
            <div className="rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 px-3 py-2 text-xs text-indigo-800 dark:text-indigo-200">
              {feedback}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/50">
          <button
            type="button"
            disabled={busy}
            onClick={handleUnregister}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Unregister All
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={loadStatus}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            <button
              type="button"
              disabled={busy || selectedExts.size === 0}
              onClick={handleRegister}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white transition cursor-pointer disabled:opacity-50"
            >
              Register Selected ({selectedExts.size})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
