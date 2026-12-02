pub mod commands;
pub mod formats;
pub mod os_integration;

use std::path::PathBuf;

use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

use commands::AppState;

fn extract_file_args(args: &[String], cwd: Option<&str>) -> (bool, Vec<String>) {
    let mut new_window = false;
    let mut files = Vec::new();

    for arg in args.iter().skip(1) {
        if arg == "--new-window" {
            new_window = true;
            continue;
        }
        if arg.starts_with('-') {
            continue;
        }
        let candidate = PathBuf::from(arg);
        let resolved = if candidate.is_absolute() {
            candidate
        } else if let Some(base) = cwd {
            PathBuf::from(base).join(candidate)
        } else {
            candidate
        };
        if resolved.is_file() {
            files.push(resolved.to_string_lossy().into_owned());
        }
    }

    (new_window, files)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let cli_args: Vec<String> = std::env::args().collect();
    let (_new_win, initial_files) = extract_file_args(&cli_args, None);

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            let (new_window, files) = extract_file_args(&argv, Some(&cwd));
            if new_window {
                let first = files.into_iter().next();
                let _ = commands::open_new_window(app.clone(), first);
                return;
            }

            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }

            if !files.is_empty() {
                let _ = app.emit("open-files", files);
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::new(initial_files))
        .invoke_handler(tauri::generate_handler![
            commands::take_pending_files,
            commands::open_file,
            commands::read_local_asset,
            commands::save_attachment,
            commands::open_attachment_in_tab,
            commands::read_mbox_message,
            commands::read_text_chunk,
            commands::filter_text_file,
            commands::open_new_window,
            commands::watch_file,
            commands::unwatch_file,
            commands::reveal_in_file_manager,
            commands::get_os_integration_status,
            commands::apply_os_integration,
            commands::remove_os_integration,
            commands::set_os_default_for_extension,
        ])
        .setup(|app| {
            let app_handle_for_nav = app.handle().clone();
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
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
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Folio");
}
