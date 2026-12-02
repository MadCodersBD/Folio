use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;
use std::process::Command;

use super::{ExtensionStatus, OsIntegrationStatus, SUPPORTED_FILE_TYPES};

const DESKTOP_FILE_NAME: &str = "folio.desktop";
const MIME_XML_NAME: &str = "folio-mime.xml";

fn data_home() -> PathBuf {
    if let Ok(dir) = std::env::var("XDG_DATA_HOME") {
        if !dir.trim().is_empty() {
            return PathBuf::from(dir);
        }
    }
    let home = std::env::var("HOME").unwrap_or_else(|_| ".".to_string());
    PathBuf::from(home).join(".local").join("share")
}

fn desktop_file_path() -> PathBuf {
    data_home().join("applications").join(DESKTOP_FILE_NAME)
}

fn mime_xml_path() -> PathBuf {
    data_home().join("mime").join("packages").join(MIME_XML_NAME)
}

pub fn get_status() -> OsIntegrationStatus {
    let exe_path = std::env::current_exe()
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_default();

    let desktop_content = fs::read_to_string(desktop_file_path()).unwrap_or_default();
    let is_registered = !desktop_content.is_empty();

    let mut extensions = Vec::with_capacity(SUPPORTED_FILE_TYPES.len());
    for ft in SUPPORTED_FILE_TYPES {
        let registered_open_with =
            is_registered && desktop_content.contains(ft.mime_type);

        let current_default_label = query_xdg_default(ft.mime_type);
        let is_default = current_default_label
            .as_deref()
            .map(|d| d == DESKTOP_FILE_NAME);

        extensions.push(ExtensionStatus {
            ext: ft.ext.to_string(),
            mime_type: ft.mime_type.to_string(),
            display_name: ft.display_name.to_string(),
            group: ft.group.to_string(),
            registered_open_with,
            is_default,
            current_default_label,
        });
    }

    OsIntegrationStatus {
        platform: "linux".to_string(),
        exe_path,
        is_registered,
        can_set_default_directly: true,
        guidance: "Folio installs a per-user .desktop entry and MIME type rules in ~/.local/share so it appears in Open With and can be set as default via xdg-mime.".to_string(),
        extensions,
    }
}

pub fn register(extensions: &[String]) -> Result<(), String> {
    let exe_path = std::env::current_exe()
        .map_err(|e| format!("Failed to locate executable: {e}"))?
        .to_string_lossy()
        .into_owned();

    let selected: HashSet<String> = extensions
        .iter()
        .map(|s| s.trim_start_matches('.').to_ascii_lowercase())
        .collect();

    let mut mime_types: Vec<&str> = Vec::new();
    for ft in SUPPORTED_FILE_TYPES {
        if (selected.is_empty() || selected.contains(ft.ext)) && !mime_types.contains(&ft.mime_type)
        {
            mime_types.push(ft.mime_type);
        }
    }

    let mime_line = if mime_types.is_empty() {
        String::new()
    } else {
        format!("{};", mime_types.join(";"))
    };

    let desktop_path = desktop_file_path();
    if let Some(parent) = desktop_path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }

    let desktop_body = format!(
        "[Desktop Entry]\n\
        Type=Application\n\
        Name=Folio\n\
        Comment=Fast native viewer for Markdown, Email/MBOX, Structured Data, and Plain Text/Logs\n\
        Exec=\"{exe_path}\" %F\n\
        Terminal=false\n\
        Categories=Utility;Office;Viewer;\n\
        StartupWMClass=folio\n\
        MimeType={mime_line}\n"
    );
    fs::write(&desktop_path, desktop_body).map_err(|e| e.to_string())?;

    let xml_path = mime_xml_path();
    if let Some(parent) = xml_path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let mime_xml = include_str!("../../linux/folio-mime.xml");
    fs::write(&xml_path, mime_xml).map_err(|e| e.to_string())?;

    refresh_databases();
    Ok(())
}

pub fn unregister() -> Result<(), String> {
    let _ = fs::remove_file(desktop_file_path());
    let _ = fs::remove_file(mime_xml_path());
    refresh_databases();
    Ok(())
}

pub fn set_default_for_extension(ext: &str) -> Result<String, String> {
    let clean_ext = ext.trim_start_matches('.').to_ascii_lowercase();
    let ft = SUPPORTED_FILE_TYPES
        .iter()
        .find(|f| f.ext == clean_ext)
        .ok_or_else(|| format!("Unsupported extension: .{clean_ext}"))?;

    if !desktop_file_path().exists() {
        register(&[clean_ext.clone()])?;
    }

    let status = Command::new("xdg-mime")
        .args(["default", DESKTOP_FILE_NAME, ft.mime_type])
        .status()
        .map_err(|e| format!("Failed to invoke xdg-mime: {e}"))?;

    if !status.success() {
        return Err(format!("xdg-mime exited with status {status}"));
    }

    Ok(format!(
        "Set Folio as the default application for {} (.{}).",
        ft.mime_type, ft.ext
    ))
}

fn query_xdg_default(mime_type: &str) -> Option<String> {
    let output = Command::new("xdg-mime")
        .args(["query", "default", mime_type])
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let trimmed = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed)
    }
}

fn refresh_databases() {
    let data = data_home();
    let _ = Command::new("update-mime-database")
        .arg(data.join("mime"))
        .status();
    let _ = Command::new("update-desktop-database")
        .arg(data.join("applications"))
        .status();
}
