use std::collections::HashSet;
use std::process::Command;

use windows_sys::Win32::UI::Shell::{SHChangeNotify, SHCNE_ASSOCCHANGED, SHCNF_IDLIST};
use winreg::enums::{HKEY_CURRENT_USER, KEY_READ};
use winreg::RegKey;

use super::{ExtensionStatus, OsIntegrationStatus, SUPPORTED_FILE_TYPES};

const CAPABILITIES_SUBKEY: &str = "Software\\Folio\\Capabilities";
const CAPABILITIES_ASSOC_SUBKEY: &str = "Software\\Folio\\Capabilities\\FileAssociations";
const REGISTERED_APPS_SUBKEY: &str = "Software\\RegisteredApplications";

fn current_exe_info() -> (String, String) {
    let exe_path = std::env::current_exe()
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_default();
    let exe_name = std::env::current_exe()
        .ok()
        .and_then(|p| p.file_name().map(|n| n.to_string_lossy().into_owned()))
        .unwrap_or_else(|| "folio.exe".to_string());
    (exe_path, exe_name)
}

pub fn get_status() -> OsIntegrationStatus {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let (exe_path, _exe_name) = current_exe_info();

    let mut any_registered = false;
    let mut extensions = Vec::with_capacity(SUPPORTED_FILE_TYPES.len());

    for ft in SUPPORTED_FILE_TYPES {
        let dot_ext = format!(".{}", ft.ext);
        let open_with_path = format!("Software\\Classes\\{dot_ext}\\OpenWithProgids");
        let registered_open_with = hkcu
            .open_subkey_with_flags(&open_with_path, KEY_READ)
            .ok()
            .map(|k| k.get_raw_value(ft.prog_id).is_ok())
            .unwrap_or(false);

        if registered_open_with {
            any_registered = true;
        }

        let user_choice_path = format!(
            "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\{dot_ext}\\UserChoice"
        );
        let current_default_label = hkcu
            .open_subkey_with_flags(&user_choice_path, KEY_READ)
            .ok()
            .and_then(|k| k.get_value::<String, _>("ProgId").ok());

        let is_default = current_default_label
            .as_deref()
            .map(|prog| prog.eq_ignore_ascii_case(ft.prog_id) || prog.starts_with("Folio."));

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
        platform: "windows".to_string(),
        exe_path,
        is_registered: any_registered,
        can_set_default_directly: false,
        guidance: "Register Folio to appear in Windows 'Open With' and Settings -> Default Apps. Windows requires confirming default apps inside System Settings.".to_string(),
        extensions,
    }
}

pub fn register(extensions: &[String]) -> Result<(), String> {
    let (exe_path, exe_name) = current_exe_info();
    if exe_path.is_empty() {
        return Err("Unable to determine Folio executable path".to_string());
    }

    let selected: HashSet<String> = extensions
        .iter()
        .map(|s| s.trim_start_matches('.').to_ascii_lowercase())
        .collect();

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let command_value = format!("\"{exe_path}\" \"%1\"");
    let icon_value = format!("\"{exe_path}\",0");

    // 1. HKCU\Software\Classes\Applications\<exe_name>
    let app_key_path = format!("Software\\Classes\\Applications\\{exe_name}");
    let (app_key, _) = hkcu
        .create_subkey(&app_key_path)
        .map_err(|e| format!("Registry error ({app_key_path}): {e}"))?;
    app_key
        .set_value("FriendlyAppName", &"Folio")
        .map_err(|e| e.to_string())?;

    let (app_cmd_key, _) = app_key
        .create_subkey("shell\\open\\command")
        .map_err(|e| e.to_string())?;
    app_cmd_key
        .set_value("", &command_value)
        .map_err(|e| e.to_string())?;

    let (supported_types_key, _) = app_key
        .create_subkey("SupportedTypes")
        .map_err(|e| e.to_string())?;

    // 2. Capabilities & RegisteredApplications
    let (cap_key, _) = hkcu
        .create_subkey(CAPABILITIES_SUBKEY)
        .map_err(|e| e.to_string())?;
    cap_key
        .set_value("ApplicationName", &"Folio")
        .map_err(|e| e.to_string())?;
    cap_key
        .set_value(
            "ApplicationDescription",
            &"Fast native viewer for Markdown, Email/MBOX, Structured Data, and Plain Text/Logs",
        )
        .map_err(|e| e.to_string())?;

    let (cap_assoc_key, _) = hkcu
        .create_subkey(CAPABILITIES_ASSOC_SUBKEY)
        .map_err(|e| e.to_string())?;

    let (reg_apps_key, _) = hkcu
        .create_subkey(REGISTERED_APPS_SUBKEY)
        .map_err(|e| e.to_string())?;
    reg_apps_key
        .set_value("Folio", &CAPABILITIES_SUBKEY)
        .map_err(|e| e.to_string())?;

    // 3. Per-extension ProgIDs & OpenWithProgids
    for ft in SUPPORTED_FILE_TYPES {
        let dot_ext = format!(".{}", ft.ext);
        let is_selected = selected.is_empty() || selected.contains(ft.ext);

        if is_selected {
            supported_types_key
                .set_value(&dot_ext, &"")
                .map_err(|e| e.to_string())?;

            let prog_path = format!("Software\\Classes\\{}", ft.prog_id);
            let (prog_key, _) = hkcu.create_subkey(&prog_path).map_err(|e| e.to_string())?;
            prog_key
                .set_value("", &ft.display_name)
                .map_err(|e| e.to_string())?;

            let (icon_key, _) = prog_key
                .create_subkey("DefaultIcon")
                .map_err(|e| e.to_string())?;
            icon_key
                .set_value("", &icon_value)
                .map_err(|e| e.to_string())?;

            let (prog_cmd, _) = prog_key
                .create_subkey("shell\\open\\command")
                .map_err(|e| e.to_string())?;
            prog_cmd
                .set_value("", &command_value)
                .map_err(|e| e.to_string())?;

            let open_with_path = format!("Software\\Classes\\{dot_ext}\\OpenWithProgids");
            let (ow_key, _) = hkcu
                .create_subkey(&open_with_path)
                .map_err(|e| e.to_string())?;
            ow_key
                .set_value(ft.prog_id, &"")
                .map_err(|e| e.to_string())?;

            cap_assoc_key
                .set_value(&dot_ext, &ft.prog_id)
                .map_err(|e| e.to_string())?;
        } else {
            let _ = supported_types_key.delete_value(&dot_ext);
            let _ = cap_assoc_key.delete_value(&dot_ext);
            let open_with_path = format!("Software\\Classes\\{dot_ext}\\OpenWithProgids");
            if let Ok(ow_key) = hkcu.open_subkey_with_flags(&open_with_path, winreg::enums::KEY_WRITE)
            {
                let _ = ow_key.delete_value(ft.prog_id);
            }
        }
    }

    notify_shell();
    Ok(())
}

pub fn unregister() -> Result<(), String> {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let (_exe_path, exe_name) = current_exe_info();

    if let Ok(reg_apps) = hkcu.open_subkey_with_flags(REGISTERED_APPS_SUBKEY, winreg::enums::KEY_WRITE)
    {
        let _ = reg_apps.delete_value("Folio");
    }

    let _ = hkcu.delete_subkey_all("Software\\Folio");
    let _ = hkcu.delete_subkey_all(format!("Software\\Classes\\Applications\\{exe_name}"));

    for ft in SUPPORTED_FILE_TYPES {
        let dot_ext = format!(".{}", ft.ext);
        let _ = hkcu.delete_subkey_all(format!("Software\\Classes\\{}", ft.prog_id));
        let open_with_path = format!("Software\\Classes\\{dot_ext}\\OpenWithProgids");
        if let Ok(ow_key) = hkcu.open_subkey_with_flags(&open_with_path, winreg::enums::KEY_WRITE) {
            let _ = ow_key.delete_value(ft.prog_id);
        }
    }

    notify_shell();
    Ok(())
}

pub fn set_default_for_extension(ext: &str) -> Result<String, String> {
    let clean_ext = ext.trim_start_matches('.').to_ascii_lowercase();
    Command::new("cmd")
        .args(["/C", "start", "", "ms-settings:defaultapps"])
        .spawn()
        .map_err(|e| format!("Failed to open Windows Default Apps settings: {e}"))?;

    Ok(format!(
        "Opened Windows Default Apps. Search for 'Folio' or '.{clean_ext}' to set Folio as your default viewer."
    ))
}

fn notify_shell() {
    unsafe {
        SHChangeNotify(
            SHCNE_ASSOCCHANGED as i32,
            SHCNF_IDLIST,
            std::ptr::null(),
            std::ptr::null(),
        );
    }
}
