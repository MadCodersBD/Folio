use serde::Serialize;

#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "windows")]
mod windows;

#[derive(Debug, Clone)]
pub struct SupportedFileType {
    pub ext: &'static str,
    pub prog_id: &'static str,
    pub mime_type: &'static str,
    pub display_name: &'static str,
    pub description: &'static str,
    pub group: &'static str,
}

pub const SUPPORTED_FILE_TYPES: &[SupportedFileType] = &[
    SupportedFileType {
        ext: "md",
        prog_id: "Folio.md",
        mime_type: "text/markdown",
        display_name: "Markdown Document",
        description: "Markdown text document",
        group: "Markdown",
    },
    SupportedFileType {
        ext: "markdown",
        prog_id: "Folio.md",
        mime_type: "text/markdown",
        display_name: "Markdown Document",
        description: "Markdown text document",
        group: "Markdown",
    },
    SupportedFileType {
        ext: "mdown",
        prog_id: "Folio.md",
        mime_type: "text/markdown",
        display_name: "Markdown Document",
        description: "Markdown text document",
        group: "Markdown",
    },
    SupportedFileType {
        ext: "mkd",
        prog_id: "Folio.md",
        mime_type: "text/markdown",
        display_name: "Markdown Document",
        description: "Markdown text document",
        group: "Markdown",
    },
    SupportedFileType {
        ext: "eml",
        prog_id: "Folio.eml",
        mime_type: "message/rfc822",
        display_name: "Email Message",
        description: "RFC 5322 email message",
        group: "Email (.eml)",
    },
    SupportedFileType {
        ext: "msg",
        prog_id: "Folio.msg",
        mime_type: "application/vnd.ms-outlook",
        display_name: "Outlook Message",
        description: "Microsoft Outlook email message",
        group: "Outlook (.msg)",
    },
];

#[derive(Debug, Clone, Serialize)]
pub struct ExtensionStatus {
    pub ext: String,
    pub mime_type: String,
    pub display_name: String,
    pub group: String,
    pub registered_open_with: bool,
    pub is_default: Option<bool>,
    pub current_default_label: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct OsIntegrationStatus {
    pub platform: String,
    pub exe_path: String,
    pub is_registered: bool,
    pub can_set_default_directly: bool,
    pub guidance: String,
    pub extensions: Vec<ExtensionStatus>,
}

pub fn get_status() -> OsIntegrationStatus {
    #[cfg(target_os = "windows")]
    {
        windows::get_status()
    }
    #[cfg(target_os = "linux")]
    {
        linux::get_status()
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        OsIntegrationStatus {
            platform: std::env::consts::OS.to_string(),
            exe_path: std::env::current_exe()
                .map(|p| p.to_string_lossy().into_owned())
                .unwrap_or_default(),
            is_registered: false,
            can_set_default_directly: false,
            guidance: "OS file association management is implemented for Windows and Linux.".to_string(),
            extensions: Vec::new(),
        }
    }
}

pub fn register(extensions: &[String]) -> Result<OsIntegrationStatus, String> {
    #[cfg(target_os = "windows")]
    {
        windows::register(extensions)?;
        Ok(windows::get_status())
    }
    #[cfg(target_os = "linux")]
    {
        linux::register(extensions)?;
        Ok(linux::get_status())
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        let _ = extensions;
        Err("Unsupported platform for OS file association registration".to_string())
    }
}

pub fn unregister() -> Result<OsIntegrationStatus, String> {
    #[cfg(target_os = "windows")]
    {
        windows::unregister()?;
        Ok(windows::get_status())
    }
    #[cfg(target_os = "linux")]
    {
        linux::unregister()?;
        Ok(linux::get_status())
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        Err("Unsupported platform for OS file association unregistration".to_string())
    }
}

pub fn set_default_for_extension(ext: &str) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        windows::set_default_for_extension(ext)
    }
    #[cfg(target_os = "linux")]
    {
        linux::set_default_for_extension(ext)
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        let _ = ext;
        Err("Unsupported platform".to_string())
    }
}
