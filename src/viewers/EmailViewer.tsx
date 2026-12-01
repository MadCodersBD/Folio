import { useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  FileText,
  FolderDown,
  Image as ImageIcon,
  Mail,
  Moon,
  Paperclip,
  Printer,
  ShieldAlert,
  Sun,
} from "lucide-react";
import type { EmailAddress, EmailAttachmentMeta, EmailDocument } from "../types/document";
import { sanitizeEmailHtml } from "../lib/sanitizeEmail";
import type { ViewerProps } from "./registry";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatAddress(addr: EmailAddress): string {
  return addr.name ? `${addr.name} <${addr.email}>` : addr.email;
}

function formatDate(raw: string | null): string {
  if (!raw) return "";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function EmailViewer({
  document: email,
  onPreviewAttachment,
}: ViewerProps<EmailDocument>) {
  const hasHtml = Boolean(email.body_html?.trim());
  const hasText = Boolean(email.body_text?.trim());

  const [bodyMode, setBodyMode] = useState<"html" | "text">(hasHtml ? "html" : "text");
  const [allowRemoteImages, setAllowRemoteImages] = useState(false);
  const [adaptiveDark, setAdaptiveDark] = useState(false);
  const [showAllHeaders, setShowAllHeaders] = useState(false);
  const [copiedAddr, setCopiedAddr] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const sanitized = useMemo(() => {
    if (!email.body_html) return null;
    return sanitizeEmailHtml({
      html: email.body_html,
      inlineAssets: email.inline_assets,
      allowRemoteImages,
      adaptiveDark,
    });
  }, [email.body_html, email.inline_assets, allowRemoteImages, adaptiveDark]);

  const visibleAttachments = useMemo(
    () => email.attachments.filter((a) => !a.is_inline),
    [email.attachments]
  );

  const handleCopyAddress = async (addr: string) => {
    await navigator.clipboard.writeText(addr);
    setCopiedAddr(addr);
    setTimeout(() => setCopiedAddr(null), 1400);
  };

  const handleSaveAttachment = async (att: EmailAttachmentMeta) => {
    const dest = await saveDialog({
      defaultPath: att.filename,
    });
    if (!dest) return;
    await invoke("save_attachment", {
      attachmentId: att.id,
      destPath: dest,
    });
    setSaveNotice(`Saved ${att.filename}`);
    setTimeout(() => setSaveNotice(null), 2500);
  };

  const handleSaveAll = async () => {
    const dir = await openDialog({
      directory: true,
      multiple: false,
      title: "Select folder to save all attachments",
    });
    if (!dir || Array.isArray(dir)) return;

    const sep = dir.includes("\\") ? "\\" : "/";
    for (const att of visibleAttachments) {
      const safeName = att.filename.replace(/[<>:"/\\|?*]/g, "_");
      await invoke("save_attachment", {
        attachmentId: att.id,
        destPath: `${dir}${sep}${safeName}`,
      });
    }
    setSaveNotice(`Saved ${visibleAttachments.length} attachment(s)`);
    setTimeout(() => setSaveNotice(null), 2500);
  };

  const renderAddressRow = (label: string, list: EmailAddress[]) => {
    if (list.length === 0) return null;
    return (
      <div className="flex items-baseline gap-2 text-xs">
        <span className="w-14 shrink-0 text-zinc-400 dark:text-zinc-500 font-medium">
          {label}
        </span>
        <div className="flex flex-wrap gap-1.5">
          {list.map((a, i) => (
            <button
              key={`${a.email}-${i}`}
              type="button"
              onClick={() => handleCopyAddress(a.email)}
              title="Click to copy email address"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200/80 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 transition cursor-pointer"
            >
              <span>{formatAddress(a)}</span>
              {copiedAddr === a.email && <Check className="w-3 h-3 text-emerald-500" />}
            </button>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-zinc-950">
      {/* Header Card */}
      <div className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 px-6 py-4 shrink-0">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-1.5">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-wide bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70">
                <Mail className="w-3 h-3" />
                {email.source_format}
              </span>
              {email.date && (
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  {formatDate(email.date)}
                </span>
              )}
              {saveNotice && (
                <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  · {saveNotice}
                </span>
              )}
            </div>
            <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100 break-words">
              {email.subject || "(No Subject)"}
            </h1>
          </div>

          {/* Controls */}
          <div className="no-print flex items-center gap-1.5 shrink-0">
            {hasHtml && hasText && (
              <div className="inline-flex rounded-lg p-0.5 bg-zinc-200/70 dark:bg-zinc-800">
                <button
                  type="button"
                  onClick={() => setBodyMode("html")}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                    bodyMode === "html"
                      ? "bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs"
                      : "text-zinc-600 dark:text-zinc-400"
                  }`}
                >
                  HTML
                </button>
                <button
                  type="button"
                  onClick={() => setBodyMode("text")}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                    bodyMode === "text"
                      ? "bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs"
                      : "text-zinc-600 dark:text-zinc-400"
                  }`}
                >
                  Plain Text
                </button>
              </div>
            )}

            {bodyMode === "html" && hasHtml && (
              <button
                type="button"
                onClick={() => setAdaptiveDark((d) => !d)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition cursor-pointer"
                title="Toggle adaptive dark background for email body"
              >
                {adaptiveDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                {adaptiveDark ? "Light Body" : "Dark Body"}
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowAllHeaders((h) => !h)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition cursor-pointer"
            >
              Headers ({email.headers.length})
              {showAllHeaders ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="mt-3 space-y-1.5">
          {renderAddressRow("From", email.from)}
          {renderAddressRow("To", email.to)}
          {renderAddressRow("Cc", email.cc)}
          {renderAddressRow("Bcc", email.bcc)}
          {renderAddressRow("Reply-To", email.reply_to)}
        </div>

        {showAllHeaders && email.headers.length > 0 && (
          <div className="mt-3 max-h-48 overflow-y-auto rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-3 text-xs font-mono">
            <table className="w-full">
              <tbody>
                {email.headers.map((h, i) => (
                  <tr key={i} className="align-top border-b last:border-0 border-zinc-100 dark:border-zinc-900">
                    <td className="py-1 pr-3 text-zinc-500 dark:text-zinc-400 whitespace-nowrap font-semibold">
                      {h.name}
                    </td>
                    <td className="py-1 text-zinc-800 dark:text-zinc-200 break-all">
                      {h.value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Attachments Strip */}
        {visibleAttachments.length > 0 && (
          <div className="no-print mt-3 pt-3 border-t border-zinc-200/80 dark:border-zinc-800/80">
            <div className="flex items-center justify-between mb-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400">
                <Paperclip className="w-3.5 h-3.5" />
                {visibleAttachments.length} Attachment{visibleAttachments.length === 1 ? "" : "s"}
              </span>
              {visibleAttachments.length > 1 && (
                <button
                  type="button"
                  onClick={handleSaveAll}
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  <FolderDown className="w-3.5 h-3.5" />
                  Save All
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {visibleAttachments.map((att) => (
                <div
                  key={att.id}
                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                >
                  <FileText className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  <div className="max-w-[180px] truncate font-medium text-zinc-800 dark:text-zinc-200" title={att.filename}>
                    {att.filename}
                  </div>
                  <span className="text-zinc-400 dark:text-zinc-500">
                    {formatBytes(att.size)}
                  </span>
                  {att.previewable && (
                    <button
                      type="button"
                      onClick={() => onPreviewAttachment(att.id)}
                      className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-indigo-600 dark:text-indigo-400 cursor-pointer"
                      title="Preview in new tab"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleSaveAttachment(att)}
                    className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 cursor-pointer"
                    title="Save attachment"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Remote Images Privacy Banner */}
      {bodyMode === "html" && sanitized && sanitized.blockedRemoteCount > 0 && !allowRemoteImages && (
        <div className="no-print flex items-center justify-between gap-3 px-6 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200 shrink-0">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              Blocked {sanitized.blockedRemoteCount} remote image
              {sanitized.blockedRemoteCount === 1 ? "" : "s"} to protect your privacy.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setAllowRemoteImages(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium bg-amber-600 hover:bg-amber-700 text-white transition cursor-pointer shrink-0"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            Load remote images
          </button>
        </div>
      )}

      {/* Email Body */}
      <div className="flex-1 min-h-0 overflow-hidden bg-white dark:bg-zinc-950">
        {bodyMode === "html" && sanitized ? (
          <iframe
            title={email.subject}
            sandbox="allow-popups allow-popups-to-escape-sandbox"
            srcDoc={sanitized.srcDoc}
            className="w-full h-full border-0 bg-white"
          />
        ) : (
          <div className="h-full overflow-y-auto p-6">
            <pre className="mx-auto max-w-4xl whitespace-pre-wrap font-sans text-[14.5px] leading-relaxed text-zinc-800 dark:text-zinc-200">
              {email.body_text || "(Empty message body)"}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
