use std::fs::File;
use std::io::Read;
use std::path::Path;

use serde::Serialize;
use thiserror::Error;

pub mod email_types;
pub mod eml;
pub mod markdown;
pub mod mbox;
pub mod msg;
pub mod plaintext;
pub mod structured;

use email_types::EmailDocument;
use eml::EmlHandler;
use markdown::{MarkdownDocument, MarkdownHandler};
use mbox::{MailboxDocument, MboxArchiveIndex, MboxHandler};
use msg::MsgHandler;
use plaintext::{PlainTextDocument, PlainTextHandler, TextFileIndex};
use structured::{StructuredDataDocument, StructuredDataHandler};

#[derive(Debug, Error)]
pub enum FormatError {
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Unsupported file format{0}")]
    Unsupported(String),
    #[error("Failed to parse document: {0}")]
    Parse(String),
}

/// Canonical parsed representation sent to the frontend.
#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum ParsedDocument {
    Markdown(MarkdownDocument),
    Email(EmailDocument),
    Mailbox(MailboxDocument),
    StructuredData(StructuredDataDocument),
    PlainText(PlainTextDocument),
}

#[derive(Debug, Clone)]
pub struct CachedAttachment {
    pub filename: String,
    pub mime_type: String,
    pub bytes: Vec<u8>,
    pub is_embedded_msg: bool,
}

pub struct ParseContext<'a> {
    pub doc_path: Option<&'a Path>,
    pub registered_attachments: Vec<(String, CachedAttachment)>,
    pub registered_mbox_index: Option<(String, MboxArchiveIndex)>,
    pub registered_text_index: Option<(String, TextFileIndex)>,
}

impl<'a> ParseContext<'a> {
    pub fn new(doc_path: Option<&'a Path>) -> Self {
        Self {
            doc_path,
            registered_attachments: Vec::new(),
            registered_mbox_index: None,
            registered_text_index: None,
        }
    }

    pub fn register_attachment(&mut self, attachment: CachedAttachment) -> String {
        let id = uuid::Uuid::new_v4().to_string();
        self.registered_attachments.push((id.clone(), attachment));
        id
    }

    pub fn register_mbox_index(&mut self, index: MboxArchiveIndex) -> String {
        let id = uuid::Uuid::new_v4().to_string();
        self.registered_mbox_index = Some((id.clone(), index));
        id
    }

    pub fn register_text_index(&mut self, index: TextFileIndex) -> String {
        let id = uuid::Uuid::new_v4().to_string();
        self.registered_text_index = Some((id.clone(), index));
        id
    }
}

pub trait FormatHandler: Send + Sync {
    fn id(&self) -> &'static str;
    fn display_name(&self) -> &'static str;
    fn extensions(&self) -> &'static [&'static str];

    /// Optional magic-byte or header sniffer when file extension is absent or unrecognized.
    fn sniff(&self, _bytes: &[u8]) -> bool {
        false
    }

    fn parse(
        &self,
        path: Option<&Path>,
        bytes: &[u8],
        ctx: &mut ParseContext,
    ) -> Result<ParsedDocument, FormatError>;

    /// File-based parsing hook allowing streaming / lazy indexing without reading the entire file.
    fn parse_file(
        &self,
        path: &Path,
        ctx: &mut ParseContext,
    ) -> Result<ParsedDocument, FormatError> {
        let bytes = std::fs::read(path)?;
        self.parse(Some(path), &bytes, ctx)
    }
}

pub struct FormatRegistry {
    handlers: Vec<Box<dyn FormatHandler>>,
}

impl FormatRegistry {
    pub fn with_defaults() -> Self {
        Self {
            handlers: vec![
                Box::new(MarkdownHandler),
                Box::new(MboxHandler),
                Box::new(EmlHandler),
                Box::new(MsgHandler),
                Box::new(StructuredDataHandler),
                Box::new(PlainTextHandler),
            ],
        }
    }

    pub fn find_handler_by_extension(&self, path: &Path) -> Option<&dyn FormatHandler> {
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_ascii_lowercase())?;
        self.handlers
            .iter()
            .find(|h| h.extensions().iter().any(|candidate| *candidate == ext))
            .map(|h| h.as_ref())
    }

    pub fn find_handler(&self, path: Option<&Path>, bytes: &[u8]) -> Option<&dyn FormatHandler> {
        if let Some(p) = path {
            if let Some(handler) = self.find_handler_by_extension(p) {
                return Some(handler);
            }
        }

        // Fallback to content sniffing (MBOX `From `, OLE2 for .msg, RFC 5322 headers for .eml, etc.)
        self.handlers
            .iter()
            .find(|h| h.sniff(bytes))
            .map(|h| h.as_ref())
    }

    pub fn parse_bytes(
        &self,
        path: Option<&Path>,
        bytes: &[u8],
        ctx: &mut ParseContext,
    ) -> Result<(&'static str, ParsedDocument), FormatError> {
        let handler = self.find_handler(path, bytes).ok_or_else(|| {
            let ext = path
                .and_then(|p| p.extension())
                .and_then(|e| e.to_str())
                .map(|e| format!(" (.{e})"))
                .unwrap_or_default();
            FormatError::Unsupported(ext)
        })?;

        let doc = handler.parse(path, bytes, ctx)?;
        Ok((handler.id(), doc))
    }

    pub fn parse_file(
        &self,
        path: &Path,
        ctx: &mut ParseContext,
    ) -> Result<(&'static str, ParsedDocument), FormatError> {
        if let Some(handler) = self.find_handler_by_extension(path) {
            let doc = handler.parse_file(path, ctx)?;
            return Ok((handler.id(), doc));
        }

        let mut file = File::open(path)?;
        let mut prefix = [0u8; 4096];
        let n = file.read(&mut prefix)?;
        let handler = self
            .handlers
            .iter()
            .find(|h| h.sniff(&prefix[..n]))
            .map(|h| h.as_ref())
            .ok_or_else(|| {
                let ext = path
                    .extension()
                    .and_then(|e| e.to_str())
                    .map(|e| format!(" (.{e})"))
                    .unwrap_or_default();
                FormatError::Unsupported(ext)
            })?;

        let doc = handler.parse_file(path, ctx)?;
        Ok((handler.id(), doc))
    }
}

/// Decodes arbitrary text bytes with UTF-8 fast path, BOM handling, and chardetng fallback.
pub fn decode_text_bytes(bytes: &[u8]) -> (String, String) {
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        let (cow, _, _) = encoding_rs::UTF_8.decode(&bytes[3..]);
        return (cow.into_owned(), "UTF-8 (BOM)".to_string());
    }
    if bytes.starts_with(&[0xFF, 0xFE]) {
        let (cow, _, _) = encoding_rs::UTF_16LE.decode(&bytes[2..]);
        return (cow.into_owned(), "UTF-16 LE".to_string());
    }
    if bytes.starts_with(&[0xFE, 0xFF]) {
        let (cow, _, _) = encoding_rs::UTF_16BE.decode(&bytes[2..]);
        return (cow.into_owned(), "UTF-16 BE".to_string());
    }

    if let Ok(utf8) = std::str::from_utf8(bytes) {
        return (utf8.to_string(), "UTF-8".to_string());
    }

    let mut detector = chardetng::EncodingDetector::new();
    detector.feed(bytes, true);
    let encoding = detector.guess(None, true);
    let (cow, actual, _) = encoding.decode(bytes);
    (cow.into_owned(), actual.name().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_utf8_and_bom_and_windows_1252() {
        let (s, enc) = decode_text_bytes("Hello, Folio!".as_bytes());
        assert_eq!(s, "Hello, Folio!");
        assert_eq!(enc, "UTF-8");

        let mut bom = vec![0xEF, 0xBB, 0xBF];
        bom.extend_from_slice(b"BOM text");
        let (s2, enc2) = decode_text_bytes(&bom);
        assert_eq!(s2, "BOM text");
        assert_eq!(enc2, "UTF-8 (BOM)");

        // Windows-1252 smart quote / euro sign (invalid UTF-8)
        let win1252 = [0x43, 0x61, 0x66, 0xE9, 0x20, 0x93, 0x68, 0x69, 0x94];
        let (s3, enc3) = decode_text_bytes(&win1252);
        assert!(!s3.is_empty());
        assert_ne!(enc3, "UTF-8");
    }

    #[test]
    fn sniffs_ole2_msg_without_extension() {
        let registry = FormatRegistry::with_defaults();
        let fake_ole2 = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1, 0x00, 0x00];
        let handler = registry.find_handler(None, &fake_ole2);
        assert_eq!(handler.map(|h| h.id()), Some("msg"));
    }

    #[test]
    fn rejects_unsupported_extension() {
        let registry = FormatRegistry::with_defaults();
        let mut ctx = ParseContext::new(None);
        let err = registry
            .parse_bytes(Some(Path::new("archive.zip")), b"PK\x03\x04", &mut ctx)
            .unwrap_err();
        assert!(matches!(err, FormatError::Unsupported(_)));
    }
}
