use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

use crate::formats::mbox::{self, MboxArchiveIndex};
use crate::formats::plaintext::{self, FilteredTextResponse, TextChunkResponse, TextFileIndex};
use crate::formats::{CachedAttachment, FormatRegistry, ParseContext, ParsedDocument};
use crate::os_integration::{self, OsIntegrationStatus};

const MAX_LOCAL_ASSET_BYTES: u64 = 25 * 1024 * 1024;
const MAX_CACHED_ATTACHMENTS: usize = 512;
const MAX_CACHED_INDEXES: usize = 32;

static WINDOW_COUNTER: AtomicUsize = AtomicUsize::new(1);

pub struct AppState {
    pub pending_files: Mutex<Vec<String>>,
    pub attachment_cache: Mutex<HashMap<String, CachedAttachment>>,
    pub attachment_order: Mutex<Vec<String>>,
    pub mbox_indexes: Mutex<HashMap<String, MboxArchiveIndex>>,
    pub mbox_order: Mutex<Vec<String>>,
    pub text_indexes: Mutex<HashMap<String, TextFileIndex>>,
    pub text_order: Mutex<Vec<String>>,
    pub watched_paths: Mutex<HashMap<String, RecommendedWatcher>>,
    pub registry: FormatRegistry,
}

impl AppState {
    pub fn new(initial_files: Vec<String>) -> Self {
        Self {
            pending_files: Mutex::new(initial_files),
            attachment_cache: Mutex::new(HashMap::new()),
            attachment_order: Mutex::new(Vec::new()),
            mbox_indexes: Mutex::new(HashMap::new()),
            mbox_order: Mutex::new(Vec::new()),
            text_indexes: Mutex::new(HashMap::new()),
            text_order: Mutex::new(Vec::new()),
            watched_paths: Mutex::new(HashMap::new()),
            registry: FormatRegistry::with_defaults(),
        }
    }

    fn store_attachments(&self, entries: Vec<(String, CachedAttachment)>) {
        if entries.is_empty() {
            return;
        }
        let mut cache = self.attachment_cache.lock().unwrap();
        let mut order = self.attachment_order.lock().unwrap();
        for (id, att) in entries {
            order.push(id.clone());
            cache.insert(id, att);
        }
        while order.len() > MAX_CACHED_ATTACHMENTS {
            let oldest = order.remove(0);
            cache.remove(&oldest);
        }
    }

    fn store_mbox_index(&self, entry: Option<(String, MboxArchiveIndex)>) {
        let Some((id, index)) = entry else {
            return;
        };
        let mut cache = self.mbox_indexes.lock().unwrap();
        let mut order = self.mbox_order.lock().unwrap();
        order.push(id.clone());
        cache.insert(id, index);
        while order.len() > MAX_CACHED_INDEXES {
            let oldest = order.remove(0);
            cache.remove(&oldest);
        }
    }

    fn store_text_index(&self, entry: Option<(String, TextFileIndex)>) {
        let Some((id, index)) = entry else {
            return;
        };
        let mut cache = self.text_indexes.lock().unwrap();
        let mut order = self.text_order.lock().unwrap();
        order.push(id.clone());
        cache.insert(id, index);
        while order.len() > MAX_CACHED_INDEXES {
            let oldest = order.remove(0);
            cache.remove(&oldest);
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct OpenedFileResponse {
    pub path: Option<String>,
    pub title: String,
    pub file_size: u64,
    pub modified_ms: Option<u64>,
    pub format_id: String,
    pub document: ParsedDocument,
}

#[derive(Debug, Clone, Serialize)]
pub struct AssetData {
    pub mime_type: String,
    pub data_uri: String,
}

#[derive(Debug, Clone, Serialize)]
struct FileChangedPayload {
    path: String,
}

#[tauri::command]
pub fn take_pending_files(state: State<'_, AppState>) -> Vec<String> {
    let mut pending = state.pending_files.lock().unwrap();
    std::mem::take(&mut *pending)
}

#[tauri::command]
pub fn open_file(path: String, state: State<'_, AppState>) -> Result<OpenedFileResponse, String> {
    let path_buf = PathBuf::from(&path);
    let metadata = fs::metadata(&path_buf)
        .map_err(|e| format!("Could not access '{}': {e}", path_buf.display()))?;

    if metadata.is_dir() {
        return Err(format!("'{}' is a directory, not a file", path_buf.display()));
    }

    let modified_ms = metadata
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64);

    let mut ctx = ParseContext::new(Some(&path_buf));
    let (format_id, document) = state
        .registry
        .parse_file(&path_buf, &mut ctx)
        .map_err(|e| e.to_string())?;

    state.store_attachments(ctx.registered_attachments);
    state.store_mbox_index(ctx.registered_mbox_index);
    state.store_text_index(ctx.registered_text_index);

    let title = path_buf
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("Untitled")
        .to_string();

    Ok(OpenedFileResponse {
        path: Some(path),
        title,
        file_size: metadata.len(),
        modified_ms,
        format_id: format_id.to_string(),
        document,
    })
}

#[tauri::command]
pub fn read_local_asset(doc_path: String, relative_path: String) -> Result<AssetData, String> {
    let doc = PathBuf::from(&doc_path);
    let base_dir = doc
        .parent()
        .ok_or_else(|| "Document has no parent directory".to_string())?;

    read_local_asset_in_dir(base_dir, &relative_path)
}

pub fn read_local_asset_in_dir(base_dir: &Path, relative_path: &str) -> Result<AssetData, String> {
    if relative_path.trim().is_empty() {
        return Err("Empty asset path".to_string());
    }

    let cleaned = relative_path
        .split(['?', '#'])
        .next()
        .unwrap_or(relative_path)
        .trim();

    let candidate = Path::new(cleaned);
    if candidate.is_absolute() {
        return Err("Absolute local asset paths are blocked for security".to_string());
    }

    let canonical_base = fs::canonicalize(base_dir)
        .map_err(|e| format!("Invalid document base directory: {e}"))?;
    let joined = canonical_base.join(candidate);
    let canonical_target = fs::canonicalize(&joined)
        .map_err(|e| format!("Asset '{}' not found: {e}", cleaned))?;

    if !canonical_target.starts_with(&canonical_base) {
        return Err("Access outside the document directory is blocked".to_string());
    }

    let meta = fs::metadata(&canonical_target).map_err(|e| e.to_string())?;
    if meta.len() > MAX_LOCAL_ASSET_BYTES {
        return Err("Local asset exceeds maximum 25 MB limit".to_string());
    }

    let bytes = fs::read(&canonical_target).map_err(|e| e.to_string())?;
    let mime_type = mime_guess::from_path(&canonical_target)
        .first_or_octet_stream()
        .essence_str()
        .to_string();
    let encoded = BASE64.encode(&bytes);

    Ok(AssetData {
        mime_type: mime_type.clone(),
        data_uri: format!("data:{mime_type};base64,{encoded}"),
    })
}

#[tauri::command]
pub fn save_attachment(
    attachment_id: String,
    dest_path: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let cache = state.attachment_cache.lock().unwrap();
    let att = cache
        .get(&attachment_id)
        .ok_or_else(|| "Attachment is no longer cached; please reopen the email".to_string())?;

    fs::write(&dest_path, &att.bytes)
        .map_err(|e| format!("Failed to save attachment to '{dest_path}': {e}"))
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "preview_kind", rename_all = "snake_case")]
pub enum AttachmentPreviewResponse {
    Document { response: OpenedFileResponse },
    Image { title: String, mime_type: String, data_uri: String, file_size: usize },
}

#[tauri::command]
pub fn open_attachment_in_tab(
    attachment_id: String,
    state: State<'_, AppState>,
) -> Result<AttachmentPreviewResponse, String> {
    let cached = {
        let cache = state.attachment_cache.lock().unwrap();
        cache
            .get(&attachment_id)
            .cloned()
            .ok_or_else(|| "Attachment is no longer cached; please reopen the email".to_string())?
    };

    if cached.mime_type.to_ascii_lowercase().starts_with("image/") {
        let encoded = BASE64.encode(&cached.bytes);
        return Ok(AttachmentPreviewResponse::Image {
            title: cached.filename,
            mime_type: cached.mime_type.clone(),
            data_uri: format!("data:{};base64,{encoded}", cached.mime_type),
            file_size: cached.bytes.len(),
        });
    }

    let fake_path = PathBuf::from(&cached.filename);
    let mut ctx = ParseContext::new(None);
    let (format_id, document) = state
        .registry
        .parse_bytes(Some(&fake_path), &cached.bytes, &mut ctx)
        .map_err(|e| e.to_string())?;

    state.store_attachments(ctx.registered_attachments);
    state.store_mbox_index(ctx.registered_mbox_index);
    state.store_text_index(ctx.registered_text_index);

    Ok(AttachmentPreviewResponse::Document {
        response: OpenedFileResponse {
            path: None,
            title: cached.filename,
            file_size: cached.bytes.len() as u64,
            modified_ms: None,
            format_id: format_id.to_string(),
            document,
        },
    })
}

#[tauri::command]
pub fn read_mbox_message(
    archive_id: String,
    message_index: usize,
    state: State<'_, AppState>,
) -> Result<ParsedDocument, String> {
    let index = {
        let cache = state.mbox_indexes.lock().unwrap();
        cache
            .get(&archive_id)
            .cloned()
            .ok_or_else(|| "Mailbox index is no longer cached; please reopen the .mbox file".to_string())?
    };

    let mut ctx = ParseContext::new(None);
    let email = mbox::read_message(&index, message_index, &mut ctx).map_err(|e| e.to_string())?;
    state.store_attachments(ctx.registered_attachments);
    Ok(ParsedDocument::Email(email))
}

#[tauri::command]
pub fn read_text_chunk(
    file_id: String,
    start_line: usize,
    line_count: usize,
    state: State<'_, AppState>,
) -> Result<TextChunkResponse, String> {
    let index = {
        let cache = state.text_indexes.lock().unwrap();
        cache
            .get(&file_id)
            .cloned()
            .ok_or_else(|| "Text file index is no longer cached; please reopen the file".to_string())?
    };

    plaintext::read_chunk(&index, start_line, line_count)
}

#[tauri::command]
pub fn filter_text_file(
    file_id: String,
    query: String,
    is_regex: bool,
    case_sensitive: bool,
    levels: Vec<String>,
    max_matches: Option<usize>,
    state: State<'_, AppState>,
) -> Result<FilteredTextResponse, String> {
    let index = {
        let cache = state.text_indexes.lock().unwrap();
        cache
            .get(&file_id)
            .cloned()
            .ok_or_else(|| "Text file index is no longer cached; please reopen the file".to_string())?
    };

    plaintext::filter_file(
        &index,
        &query,
        is_regex,
        case_sensitive,
        &levels,
        max_matches.unwrap_or(5000),
    )
}

#[tauri::command]
pub fn open_new_window(app: AppHandle, file_path: Option<String>) -> Result<(), String> {
    let id = WINDOW_COUNTER.fetch_add(1, Ordering::Relaxed);
    let label = format!("folio-win-{id}");

    let url = if let Some(path) = file_path {
        let encoded: String = path
            .bytes()
            .map(|b| match b {
                b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                    (b as char).to_string()
                }
                _ => format!("%{b:02X}"),
            })
            .collect();
        WebviewUrl::App(format!("index.html?open={encoded}").into())
    } else {
        WebviewUrl::App("index.html".into())
    };

    let app_handle_for_nav = app.clone();
    WebviewWindowBuilder::new(&app, label, url)
        .title("Folio")
        .inner_size(1180.0, 780.0)
        .min_inner_size(680.0, 480.0)
        .on_new_window(move |target_url, _features| {
            let scheme = target_url.scheme();
            if scheme == "http" || scheme == "https" || scheme == "mailto" {
                let _ = app_handle_for_nav
                    .opener()
                    .open_url(target_url.as_str(), None::<&str>);
            }
            tauri::webview::NewWindowResponse::Deny
        })
        .build()
        .map_err(|e| format!("Failed to open new window: {e}"))?;

    Ok(())
}

#[tauri::command]
pub fn watch_file(
    path: String,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let mut watched = state.watched_paths.lock().unwrap();
    if watched.contains_key(&path) {
        return Ok(());
    }

    let path_clone = path.clone();
    let app_clone = app.clone();
    let mut watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
        if let Ok(event) = res {
            if matches!(
                event.kind,
                notify::EventKind::Modify(_) | notify::EventKind::Create(_)
            ) {
                let _ = app_clone.emit(
                    "file-changed",
                    FileChangedPayload {
                        path: path_clone.clone(),
                    },
                );
            }
        }
    })
    .map_err(|e| format!("Failed to create watcher: {e}"))?;

    watcher
        .watch(Path::new(&path), RecursiveMode::NonRecursive)
        .map_err(|e| format!("Failed to watch file '{path}': {e}"))?;

    watched.insert(path, watcher);
    Ok(())
}

#[tauri::command]
pub fn unwatch_file(path: String, state: State<'_, AppState>) {
    let mut watched = state.watched_paths.lock().unwrap();
    watched.remove(&path);
}

#[tauri::command]
pub fn reveal_in_file_manager(app: AppHandle, path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    let target = p.parent().unwrap_or(&p);
    app.opener()
        .open_path(target.to_string_lossy().as_ref(), None::<&str>)
        .map_err(|e| format!("Failed to open folder: {e}"))
}

#[tauri::command]
pub fn get_os_integration_status() -> OsIntegrationStatus {
    os_integration::get_status()
}

#[tauri::command]
pub fn apply_os_integration(extensions: Vec<String>) -> Result<OsIntegrationStatus, String> {
    os_integration::register(&extensions)
}

#[tauri::command]
pub fn remove_os_integration() -> Result<OsIntegrationStatus, String> {
    os_integration::unregister()
}

#[tauri::command]
pub fn set_os_default_for_extension(ext: String) -> Result<String, String> {
    os_integration::set_default_for_extension(&ext)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_path_traversal_for_local_assets() {
        let dir = tempfile::tempdir().unwrap();
        let sub = dir.path().join("docs");
        fs::create_dir_all(&sub).unwrap();
        fs::write(dir.path().join("secret.txt"), b"secret").unwrap();
        fs::write(sub.join("ok.png"), b"\x89PNG\r\n\x1a\n").unwrap();

        let err = read_local_asset_in_dir(&sub, "../secret.txt").unwrap_err();
        assert!(err.contains("blocked"));

        let ok = read_local_asset_in_dir(&sub, "ok.png").unwrap();
        assert!(ok.data_uri.starts_with("data:image/png;base64,"));
    }
}
