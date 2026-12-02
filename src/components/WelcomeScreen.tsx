import { Braces, FileSpreadsheet, FileText, FolderOpen, Mail, MonitorCog, ScrollText, Trash2 } from "lucide-react";

interface WelcomeScreenProps {
  recentFiles: string[];
  onOpenFilePicker: () => void;
  onOpenRecent: (path: string) => void;
  onClearRecent: () => void;
  onOpenOsSettings: () => void;
}

function fileNameFromPath(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

export function WelcomeScreen({
  recentFiles,
  onOpenFilePicker,
  onOpenRecent,
  onClearRecent,
  onOpenOsSettings,
}: WelcomeScreenProps) {
  return (
    <div className="h-full overflow-y-auto flex items-center justify-center p-8 bg-zinc-50 dark:bg-zinc-950">
      <div className="w-full max-w-2xl space-y-8">
        {/* Hero */}
        <div className="text-center space-y-3">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-indigo-600 text-white flex items-center justify-center text-2xl font-bold shadow-lg shadow-indigo-600/20">
            F
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Folio
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-lg mx-auto">
            Fast native reader for Markdown, emails &amp; archives (<code className="font-mono">.eml</code>, <code className="font-mono">.msg</code>, <code className="font-mono">.mbox</code>), structured data (<code className="font-mono">.json</code>, <code className="font-mono">.yaml</code>, <code className="font-mono">.xml</code>, <code className="font-mono">.csv</code>, <code className="font-mono">.tsv</code>), and logs/text (<code className="font-mono">.txt</code>, <code className="font-mono">.log</code>).
          </p>
        </div>

        {/* Dropzone + Primary CTA */}
        <div className="rounded-2xl border-2 border-dashed border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-8 text-center space-y-4">
          <div className="flex items-center justify-center gap-3 text-zinc-400 dark:text-zinc-500">
            <FileText className="w-6 h-6 text-indigo-500" />
            <Mail className="w-6 h-6 text-amber-500" />
            <Braces className="w-6 h-6 text-teal-500" />
            <FileSpreadsheet className="w-6 h-6 text-emerald-500" />
            <ScrollText className="w-6 h-6 text-slate-500" />
          </div>
          <div>
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              Drop Markdown, Email/MBOX, JSON/YAML/XML, CSV/TSV, or TXT/LOG files anywhere here
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Or open files directly from your computer (`Ctrl+O`)
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={onOpenFilePicker}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium shadow-xs transition cursor-pointer"
            >
              <FolderOpen className="w-4 h-4" />
              Open File...
            </button>
            <button
              type="button"
              onClick={onOpenOsSettings}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-sm font-medium transition cursor-pointer"
            >
              <MonitorCog className="w-4 h-4" />
              Set Default Viewer / Open With
            </button>
          </div>
        </div>

        {/* Recent Files */}
        {recentFiles.length > 0 && (
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/40 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Recent Files
              </span>
              <button
                type="button"
                onClick={onClearRecent}
                className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                Clear
              </button>
            </div>
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800/60 max-h-60 overflow-y-auto">
              {recentFiles.map((path) => (
                <button
                  key={path}
                  type="button"
                  onClick={() => onOpenRecent(path)}
                  className="w-full flex items-center justify-between gap-4 px-4 py-2.5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition cursor-pointer"
                >
                  <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200 truncate">
                    {fileNameFromPath(path)}
                  </span>
                  <span className="text-xs text-zinc-400 dark:text-zinc-500 truncate max-w-[340px] font-mono">
                    {path}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
