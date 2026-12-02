# OS Integration Guide (Windows & Linux)

Folio supports OS **"Open With"** menus and **Default Viewer** selection through two complementary mechanisms:
1. **Installer-time registration** (`tauri.conf.json` `bundle.fileAssociations`, NSIS hooks, and Linux `.deb`/`.rpm` MIME XML).
2. **In-app per-user registration** (`File Associations` modal in the top bar), allowing portable binaries or dev builds to register cleanly without Administrator or `sudo` rights.

---

## Windows Integration (`src-tauri/src/os_integration/windows.rs` & `nsis/hooks.nsh`)

All entries are written under **`HKEY_CURRENT_USER` (`HKCU`)**:

- `HKCU\Software\Classes\Applications\<exe_name>\FriendlyAppName` = `"Folio"`
- `HKCU\Software\Classes\Applications\<exe_name>\shell\open\command` = `"<exe_path>" "%1"`
- `HKCU\Software\Classes\Applications\<exe_name>\SupportedTypes\.<ext>` = `""`
- `HKCU\Software\Classes\Folio.<ext>` + `DefaultIcon` + `shell\open\command`
- `HKCU\Software\Classes\.<ext>\OpenWithProgids\Folio.<ext>` = `""`
- `HKCU\Software\Folio\Capabilities\FileAssociations\.<ext>` = `"Folio.<ext>"`
- `HKCU\Software\RegisteredApplications\Folio` = `"Software\Folio\Capabilities"`

After updating keys, Folio invokes `SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, ...)` so Windows Explorer refreshes context menus immediately.

> **Why Folio opens `ms-settings:defaultapps` instead of writing `UserChoice`:**
> Windows 10 and 11 protect `HKCU\...\Explorer\FileExts\.<ext>\UserChoice` with a system-computed cryptographic hash to prevent applications from hijacking user defaults. Registering `Capabilities` + `RegisteredApplications` + `OpenWithProgids` makes Folio a first-class citizen in **Open With** and **Settings → Apps → Default Apps**, where Windows lets the user confirm the default in one click.

---

## Linux Integration (`src-tauri/src/os_integration/linux.rs` & `linux/folio-mime.xml`)

Folio uses standard FreeDesktop specifications under `$XDG_DATA_HOME` (defaulting to `~/.local/share`):

- **Desktop Entry**: `~/.local/share/applications/folio.desktop`
  - `Exec="<exe_path>" %F`
  - `MimeType=text/markdown;message/rfc822;application/vnd.ms-outlook;application/mbox;application/json;application/x-yaml;application/xml;text/csv;text/tab-separated-values;text/plain;`
- **MIME Definition**: `~/.local/share/mime/packages/folio-mime.xml`
  - Declares globs for `*.md`, `*.markdown`, `*.mdown`, `*.mkd`, `*.eml`, `*.msg` (including OLE2 magic bytes `\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1`), `*.mbox`, `*.mbx`, `*.json`, `*.yaml`, `*.yml`, `*.xml`, `*.csv`, `*.tsv`, `*.txt`, and `*.log`.
- Refreshes databases via `update-mime-database` and `update-desktop-database`.
- Setting defaults directly uses `xdg-mime default folio.desktop <mime-type>`, and status checks query `xdg-mime query default <mime-type>`.
