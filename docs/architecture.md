# Folio Architecture

Folio uses a split **Rust backend + React/TypeScript frontend** connected via typed Tauri v2 IPC commands. Heavy parsing, charset detection, OLE2/MIME decoding, and OS registry/MIME operations stay in Rust; interactive viewing, sanitization, and presentation stay in React.

```mermaid
flowchart TD
    OS["Windows Explorer / Linux File Manager / CLI"] -->|"Launch / Open With"| SI["Tauri Single-Instance Plugin"]
    SI -->|"Cold start: AppState.pending_files<br/>Warm start: open-files event"| RustCore["Rust Backend (src-tauri)"]

    subgraph RustCore
        Cmds["IPC Commands (commands.rs)"]
        Reg["FormatRegistry (formats/mod.rs)"]
        MD["MarkdownHandler"]
        MBOX["MboxHandler (streaming index)"]
        EML["EmlHandler (mail-parser)"]
        MSG["MsgHandler (msg_parser)"]
        DATA["StructuredDataHandler"]
        TXT["PlainTextHandler (chunked)"]
        OSInt["os_integration (windows.rs / linux.rs)"]
        Watch["File Watcher (notify)"]
    end

    Cmds --> Reg
    Reg --> MD & MBOX & EML & MSG & DATA & TXT
    Cmds --> OSInt

    RustCore <-->|"JSON DTOs"| Frontend

    subgraph Frontend["React + TypeScript (src/)"]
        Tabs["useTabs Store"]
        VReg["VIEWER_REGISTRY"]
        VMD["MarkdownViewer"]
        VEmail["EmailViewer"]
        VMbox["MboxViewer"]
        VData["StructuredDataViewer"]
        VTxt["PlainTextViewer"]
        OSSet["OsIntegrationModal"]
    end

    Tabs --> VReg
    VReg --> VMD & VEmail & VMbox & VData & VTxt
```

## Extensible Format Registry

### Backend (`src-tauri/src/formats/mod.rs`)

Every supported file format implements `FormatHandler`:

```rust
pub trait FormatHandler: Send + Sync {
    fn id(&self) -> &'static str;
    fn display_name(&self) -> &'static str;
    fn extensions(&self) -> &'static [&'static str];
    fn sniff(&self, _bytes: &[u8]) -> bool { false }
    fn parse(
        &self,
        path: Option<&Path>,
        bytes: &[u8],
        ctx: &mut ParseContext,
    ) -> Result<ParsedDocument, FormatError>;
}
```

`FormatRegistry::parse_file` first matches by lowercase file extension to stream or index large files directly (`MboxHandler`, `PlainTextHandler`), and falls back to `sniff()` on the leading bytes (MBOX `From ` envelope, OLE2 magic bytes for `.msg`, RFC 5322 header signatures for `.eml`, JSON/XML sniffing) when a file lacks an extension.

### Frontend (`src/viewers/registry.ts`)

`VIEWER_REGISTRY` maps `ParsedDocument["kind"]` to its React viewer component, tab badge label, and styling. Adding a new format requires:
1. Adding a `FormatHandler` implementation and `ParsedDocument` variant in `src-tauri/src/formats/`.
2. Adding the corresponding TypeScript interface in `src/types/document.ts`.
3. Registering the viewer component in `src/viewers/registry.ts`.
4. Adding the extension/MIME entry to `src-tauri/tauri.conf.json` and `src-tauri/src/os_integration/mod.rs`.

## Single-Instance Cold & Warm Launch Flow

1. **Cold start**: OS launches `folio.exe <file>`. `lib.rs` stores file arguments in `AppState.pending_files`. Once the WebView mounts, `useTabs` invokes `take_pending_files` and opens each file in a tab—eliminating startup race conditions.
2. **Warm start**: OS launches a second `folio.exe <file>`. `tauri-plugin-single-instance` intercepts it, focuses/unminimizes the existing window, and emits `"open-files"` to the active frontend. Passing `--new-window` explicitly spawns a separate window.

## Security Model

- **Email HTML isolation**: Email bodies are sanitized via `DOMPurify` (forbidding `<script>`, `<iframe>`, `<object>`, `<embed>`, `<form>`, and inline `on*` handlers), rendered inside `<iframe sandbox="allow-popups allow-popups-to-escape-sandbox">` without `allow-same-origin`, and block remote `http(s)://` images until the user explicitly opts in.
- **External links**: `WebviewWindowBuilder::on_new_window` intercepts `target="_blank"` navigation inside the WebView/iframe and opens `http(s)://` and `mailto:` links in the OS default browser via `tauri-plugin-opener`.
- **Markdown local assets**: `read_local_asset` canonicalizes both the document directory and target path, rejecting absolute paths and `..` traversal outside the document's parent folder.
