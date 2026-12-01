import { useEffect, useRef } from "react";
import { Search, X } from "lucide-react";

interface FindBarProps {
  open: boolean;
  query: string;
  onChange: (next: string) => void;
  onClose: () => void;
}

export function FindBar({ open, query, onChange, onClose }: FindBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [open]);

  if (!open) return null;

  return (
    <div className="no-print fixed top-14 right-5 z-30 flex items-center gap-2 px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg">
      <Search className="w-3.5 h-3.5 text-zinc-400" />
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
        }}
        placeholder="Find in document..."
        className="w-52 bg-transparent text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
      />
      <button
        type="button"
        onClick={onClose}
        className="p-0.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 cursor-pointer"
        title="Close (Esc)"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
