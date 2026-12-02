import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowUpDown, Inbox, Loader2, Paperclip, Search, X } from "lucide-react";
import type { EmailDocument, MailboxDocument } from "../types/document";
import { EmailViewer } from "./EmailViewer";
import type { ViewerProps } from "./registry";

type SortMode = "order" | "newest" | "oldest" | "largest";

const MAX_CLIENT_MESSAGE_CACHE = 25;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatShortDate(raw: string | null): string {
  if (!raw) return "";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function MboxViewer({
  document: mailbox,
  filePath,
  zoom,
  searchQuery,
  onPreviewAttachment,
}: ViewerProps<MailboxDocument>) {
  const [localFilter, setLocalFilter] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("order");
  const [selectedIndex, setSelectedIndex] = useState<number | null>(
    mailbox.messages.length > 0 ? mailbox.messages[0].index : null
  );
  const [activeEmail, setActiveEmail] = useState<EmailDocument | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const listRef = useRef<HTMLDivElement>(null);
  const cacheRef = useRef<Map<string, EmailDocument>>(new Map());

  useEffect(() => {
    setSelectedIndex(mailbox.messages.length > 0 ? mailbox.messages[0].index : null);
    setActiveEmail(null);
    setLoadError(null);
  }, [mailbox.archive_id, mailbox.messages]);

  const effectiveNeedle = (localFilter || searchQuery).trim().toLowerCase();

  const visibleMessages = useMemo(() => {
    let list = mailbox.messages;
    if (effectiveNeedle) {
      list = list.filter(
        (m) =>
          m.subject.toLowerCase().includes(effectiveNeedle) ||
          m.from.toLowerCase().includes(effectiveNeedle) ||
          m.to.toLowerCase().includes(effectiveNeedle)
      );
    }

    if (sortMode === "order") return list;

    const copy = [...list];
    if (sortMode === "largest") {
      copy.sort((a, b) => b.size - a.size);
    } else if (sortMode === "newest" || sortMode === "oldest") {
      const dir = sortMode === "newest" ? -1 : 1;
      copy.sort((a, b) => {
        const ta = a.date ? Date.parse(a.date) : NaN;
        const tb = b.date ? Date.parse(b.date) : NaN;
        if (Number.isNaN(ta) && Number.isNaN(tb)) return a.index - b.index;
        if (Number.isNaN(ta)) return 1;
        if (Number.isNaN(tb)) return -1;
        return (ta - tb) * dir;
      });
    }
    return copy;
  }, [mailbox.messages, effectiveNeedle, sortMode]);

  const rowVirtualizer = useVirtualizer({
    count: visibleMessages.length,
    getScrollElement: () => listRef.current,
    estimateSize: () => 74,
    overscan: 8,
  });

  useEffect(() => {
    if (selectedIndex === null) {
      setActiveEmail(null);
      return;
    }

    const cacheKey = `${mailbox.archive_id}:${selectedIndex}`;
    const cached = cacheRef.current.get(cacheKey);
    if (cached) {
      setActiveEmail(cached);
      setLoadError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    void invoke<EmailDocument>("read_mbox_message", {
      archiveId: mailbox.archive_id,
      messageIndex: selectedIndex,
    })
      .then((emailDoc) => {
        if (cancelled) return;
        const cache = cacheRef.current;
        if (cache.size >= MAX_CLIENT_MESSAGE_CACHE) {
          const oldestKey = cache.keys().next().value;
          if (oldestKey !== undefined) cache.delete(oldestKey);
        }
        cache.set(cacheKey, emailDoc);
        setActiveEmail(emailDoc);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(String(err));
        setActiveEmail(null);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [mailbox.archive_id, selectedIndex]);

  const handleListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (visibleMessages.length === 0) return;
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const curPos = visibleMessages.findIndex((m) => m.index === selectedIndex);
    const nextPos =
      e.key === "ArrowDown"
        ? Math.min(visibleMessages.length - 1, curPos === -1 ? 0 : curPos + 1)
        : Math.max(0, curPos === -1 ? 0 : curPos - 1);
    setSelectedIndex(visibleMessages[nextPos].index);
    rowVirtualizer.scrollToIndex(nextPos, { align: "auto" });
  };

  if (mailbox.total_messages === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-2 text-zinc-500 dark:text-zinc-400 bg-white dark:bg-zinc-950 p-6">
        <Inbox className="w-10 h-10 opacity-40" />
        <p className="text-sm font-medium">This MBOX archive contains no messages.</p>
      </div>
    );
  }

  return (
    <div className="flex h-full bg-white dark:bg-zinc-950 overflow-hidden">
      {/* Left Message Index Sidebar */}
      <aside className="no-print w-[340px] shrink-0 border-r border-zinc-200 dark:border-zinc-800 flex flex-col bg-zinc-50/50 dark:bg-zinc-900/40">
        <div className="p-3 border-b border-zinc-200 dark:border-zinc-800 space-y-2 shrink-0">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 pointer-events-none" />
            <input
              type="text"
              value={localFilter}
              onChange={(e) => setLocalFilter(e.target.value)}
              placeholder="Filter subject, sender, recipient..."
              className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
            {localFilter && (
              <button
                type="button"
                onClick={() => setLocalFilter("")}
                className="absolute right-2 p-0.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
            <span>
              {visibleMessages.length === mailbox.total_messages
                ? `${mailbox.total_messages.toLocaleString()} messages`
                : `${visibleMessages.length.toLocaleString()} of ${mailbox.total_messages.toLocaleString()} messages`}
            </span>
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <ArrowUpDown className="w-3 h-3" />
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="bg-transparent text-zinc-700 dark:text-zinc-300 font-medium focus:outline-none cursor-pointer"
              >
                <option value="order">Archive Order</option>
                <option value="newest">Newest First</option>
                <option value="oldest">Oldest First</option>
                <option value="largest">Largest First</option>
              </select>
            </label>
          </div>
        </div>

        <div
          ref={listRef}
          tabIndex={0}
          onKeyDown={handleListKeyDown}
          className="flex-1 overflow-y-auto focus:outline-none"
        >
          {visibleMessages.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-400">
              No messages match your filter.
            </div>
          ) : (
            <div
              style={{
                height: `${rowVirtualizer.getTotalSize()}px`,
                position: "relative",
                width: "100%",
              }}
            >
              {rowVirtualizer.getVirtualItems().map((vRow) => {
                const msg = visibleMessages[vRow.index];
                const isSelected = msg.index === selectedIndex;
                return (
                  <button
                    key={msg.index}
                    type="button"
                    onClick={() => setSelectedIndex(msg.index)}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      height: `${vRow.size}px`,
                      transform: `translateY(${vRow.start}px)`,
                    }}
                    className={`w-full text-left px-3.5 py-2.5 border-b border-zinc-200/70 dark:border-zinc-800/70 transition cursor-pointer flex flex-col justify-between ${
                      isSelected
                        ? "bg-indigo-50/90 dark:bg-indigo-950/50 border-l-2 border-l-indigo-500"
                        : "hover:bg-zinc-100/80 dark:hover:bg-zinc-800/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300 truncate">
                        {msg.from || "(Unknown sender)"}
                      </span>
                      <span className="text-[10.5px] text-zinc-400 dark:text-zinc-500 shrink-0">
                        {formatShortDate(msg.date)}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {msg.subject}
                    </div>
                    <div className="flex items-center justify-between text-[10.5px] text-zinc-400 dark:text-zinc-500">
                      <span>#{msg.index + 1} · {formatBytes(msg.size)}</span>
                      {msg.has_attachments && (
                        <Paperclip className="w-3 h-3 text-zinc-500 dark:text-zinc-400" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Right Selected Message Pane */}
      <section className="flex-1 min-w-0 h-full overflow-hidden">
        {loading ? (
          <div className="h-full flex items-center justify-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
            Loading message...
          </div>
        ) : loadError ? (
          <div className="h-full flex items-center justify-center p-6 text-xs text-red-600 dark:text-red-400">
            {loadError}
          </div>
        ) : activeEmail ? (
          <EmailViewer
            key={`${mailbox.archive_id}-${selectedIndex}`}
            document={activeEmail}
            filePath={filePath}
            zoom={zoom}
            searchQuery={searchQuery}
            onPreviewAttachment={onPreviewAttachment}
          />
        ) : (
          <div className="h-full flex items-center justify-center text-xs text-zinc-400">
            Select a message from the archive list.
          </div>
        )}
      </section>
    </div>
  );
}
