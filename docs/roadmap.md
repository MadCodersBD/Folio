# Folio Roadmap

## Phase 1 — Core Document & Email Viewer (Implemented)

- [x] Tauri v2 + Rust + React/TypeScript multi-tab, single-instance shell
- [x] Extensible backend `FormatRegistry` and frontend `VIEWER_REGISTRY`
- [x] Markdown viewer (GFM, syntax highlighting, YAML frontmatter, TOC, local images, raw view, print/PDF)
- [x] EML viewer (`mail-parser`, headers, attachments, `cid:` inline images, privacy-first sandboxed HTML)
- [x] Outlook MSG viewer (`msg_parser`, compressed RTF-to-HTML fallback, MAPI headers, attachments & `cid:`)
- [x] Windows (`HKCU` Registry + NSIS hooks) & Linux (`.desktop` + `shared-mime-info` + `xdg-mime`) integration
- [x] Automated unit tests (Rust & Vitest) + repository documentation

## Phase 2 — Extended Formats (Implemented)

1. **Mailbox Archives (`.mbox`, `.mbx`)**
   - [x] Streaming `From ` envelope indexer in Rust (`src-tauri/src/formats/mbox.rs`) storing byte offsets rather than loading entire archives into memory.
   - [x] Lazy `read_mbox_message` IPC command delegating individual messages to `EmlHandler` (`parse_mail_message`) and rendering inside a split-pane `MboxViewer` that reuses `EmailViewer`.
2. **Structured Data (`.json`, `.yaml`, `.yml`, `.xml`, `.csv`, `.tsv`)**
   - [x] Collapsible interactive tree view + syntax-highlighted raw view for JSON/YAML/XML (`src-tauri/src/formats/structured.rs`, `src/lib/structuredData.ts`, `src/viewers/StructuredDataViewer.tsx`).
   - [x] Virtualized sortable/filterable data table for CSV/TSV (`@tanstack/react-virtual`) with RFC 4180 parsing and `;`-delimiter fallback.
3. **Plain Text & Logs (`.txt`, `.log`)**
   - [x] Virtualized line-numbered viewer (`src-tauri/src/formats/plaintext.rs`, `src/viewers/PlainTextViewer.tsx`) with word-wrap toggle, large-file chunking (`read_text_chunk`, `filter_text_file`), log-level badge highlighting (`ERROR`/`WARN`/`INFO`/`DEBUG`), and fast regex/substring filter bar.
