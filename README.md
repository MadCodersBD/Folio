# Folio

**Folio** is a fast, lightweight, native desktop file viewer for **Windows and Linux** built with **Tauri v2 (Rust + React/TypeScript)**.

Designed as a clean, multi-tab, single-instance reader, Folio lets you open and inspect documents and email files directly from Windows Explorer or Linux file managers—and register cleanly in **Open With** menus and **Default Apps** settings.

## Features

- **Markdown (`.md`, `.markdown`, `.mdown`, `.mkd`)**
  - GitHub Flavored Markdown (tables, task lists, strikethrough, autolinks)
  - Syntax-highlighted code blocks with one-click copy
  - Collapsible YAML frontmatter inspector and Table of Contents sidebar
  - Local relative image rendering (strictly sandboxed to the document's directory)
  - Raw source view, zoom, light/dark/system themes, and clean Print / PDF output
- **Email Messages & Archives (`.eml`, `.msg`, `.mbox`, `.mbx`)**
  - High-fidelity RFC 5322 `.eml` parsing (`mail-parser`) and OLE2/MAPI `.msg` parsing (`msg_parser`, including compressed RTF-to-HTML fallback)
  - Streaming `.mbox` / `.mbx` byte-offset indexer with virtualized split-pane message list, sorting, filtering, and lazy per-message reading
  - Clean header cards with copyable recipient chips and expandable raw headers
  - Attachment bar with **Save**, **Save All**, and in-tab **Preview** for supported formats and images
  - **Privacy-first rendering**: DOMPurify sanitization + sandboxed `<iframe>` (no scripts) + remote tracking images blocked by default with per-message opt-in, while inline `cid:` images render offline
- **Structured & Tabular Data (`.json`, `.yaml`, `.yml`, `.xml`, `.csv`, `.tsv`)**
  - Virtualized collapsible tree inspector with search filtering, XML attribute chips, and copy path/value actions
  - Syntax-highlighted raw source view (with JSON pretty/original toggle)
  - Virtualized sortable and filterable data table for `.csv` (comma/semicolon auto-detection, RFC 4180 quoting) and `.tsv` with one-click cell copy and filtered CSV export
- **Plain Text & Logs (`.txt`, `.log`)**
  - Virtualized line-numbered viewer with word-wrap toggle and large-file streaming/chunking
  - Log-level badge highlighting (`ERROR`, `WARN`, `INFO`, `DEBUG`) with level filter pills
  - Fast substring and regular expression (`.*`) filter bar with match highlighting
- **Native Desktop Workflow**
  - Multi-tab single-instance windowing (double-clicking new files opens tabs in the active window; `--new-window` supported)
  - Drag-and-drop, recent files, live disk-change detection, and keyboard shortcuts
  - Built-in per-user **OS File Associations** manager (no admin/`sudo` needed) plus native NSIS / `.deb` / `.rpm` / `.AppImage` bundle integration

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+O` | Open file(s) |
| `Ctrl+W` | Close active tab |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Next / previous tab |
| `Ctrl+Shift+N` | Open new window |
| `Ctrl+F` | Find in document |
| `Ctrl+R` | Reload file from disk |
| `Ctrl+P` | Print / Save as PDF |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | Zoom in / out / reset |

## Development & Building

### Prerequisites

- **Rust** (stable toolchain)
- **Node.js** 20+
- **Windows**: Visual Studio C++ Build Tools + WebView2 Runtime (built-in on Windows 10/11)
- **Linux**: `libwebkit2gtk-4.1-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `patchelf` (standard Tauri v2 dependencies)

### Commands

```bash
# Install frontend dependencies
npm install

# Run in development mode
npm run tauri dev

# Run frontend unit tests
npm test

# Run Rust backend tests
cargo test --manifest-path src-tauri/Cargo.toml

# Build production installer / packages
npm run tauri build
```

## Documentation

- [Architecture Overview](docs/architecture.md)
- [Windows & Linux OS Integration](docs/os-integration.md)
- [Roadmap (Phase 1 & Phase 2)](docs/roadmap.md)
