use std::fs::File;
use std::io::{BufRead, BufReader, Cursor, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use mail_parser::{Address, MessageParser};
use serde::Serialize;

use super::email_types::EmailDocument;
use super::{FormatError, FormatHandler, ParseContext, ParsedDocument};

const MAX_HEADER_CAPTURE_BYTES: usize = 64 * 1024;

#[derive(Debug, Clone)]
pub enum MboxSource {
    File(PathBuf),
    Memory(Vec<u8>),
}

#[derive(Debug, Clone)]
pub struct MboxMessageSpan {
    pub byte_offset: u64,
    pub byte_length: u64,
}

#[derive(Debug, Clone)]
pub struct MboxArchiveIndex {
    pub source: MboxSource,
    pub spans: Vec<MboxMessageSpan>,
}

#[derive(Debug, Clone, Serialize)]
pub struct MboxMessageSummary {
    pub index: usize,
    pub subject: String,
    pub from: String,
    pub to: String,
    pub date: Option<String>,
    pub size: u64,
    pub has_attachments: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct MailboxDocument {
    pub archive_id: String,
    pub total_messages: usize,
    pub total_bytes: u64,
    pub messages: Vec<MboxMessageSummary>,
}

pub struct MboxHandler;

impl FormatHandler for MboxHandler {
    fn id(&self) -> &'static str {
        "mbox"
    }

    fn display_name(&self) -> &'static str {
        "Mailbox Archive (.mbox)"
    }

    fn extensions(&self) -> &'static [&'static str] {
        &["mbox", "mbx"]
    }

    fn sniff(&self, bytes: &[u8]) -> bool {
        let first_line_end = bytes
            .iter()
            .position(|b| *b == b'\n')
            .map(|idx| idx + 1)
            .unwrap_or(bytes.len());
        is_mbox_from_line(&bytes[..first_line_end], true)
    }

    fn parse(
        &self,
        _path: Option<&Path>,
        bytes: &[u8],
        ctx: &mut ParseContext,
    ) -> Result<ParsedDocument, FormatError> {
        let mut cursor = Cursor::new(bytes);
        let (spans, messages, total_bytes) = index_mbox_reader(&mut cursor)?;
        let archive_id = ctx.register_mbox_index(MboxArchiveIndex {
            source: MboxSource::Memory(bytes.to_vec()),
            spans,
        });
        Ok(ParsedDocument::Mailbox(MailboxDocument {
            archive_id,
            total_messages: messages.len(),
            total_bytes,
            messages,
        }))
    }

    fn parse_file(
        &self,
        path: &Path,
        ctx: &mut ParseContext,
    ) -> Result<ParsedDocument, FormatError> {
        let file = File::open(path)?;
        let mut reader = BufReader::with_capacity(64 * 1024, file);
        let (spans, messages, total_bytes) = index_mbox_reader(&mut reader)?;
        let archive_id = ctx.register_mbox_index(MboxArchiveIndex {
            source: MboxSource::File(path.to_path_buf()),
            spans,
        });
        Ok(ParsedDocument::Mailbox(MailboxDocument {
            archive_id,
            total_messages: messages.len(),
            total_bytes,
            messages,
        }))
    }
}

pub fn is_mbox_from_line(line: &[u8], prev_was_blank_or_start: bool) -> bool {
    if !prev_was_blank_or_start || !line.starts_with(b"From ") {
        return false;
    }
    let text = String::from_utf8_lossy(&line[5..]);
    let mut tokens = text.split_whitespace();
    tokens.next().is_some() && tokens.next().is_some()
}

fn is_blank_line(line: &[u8]) -> bool {
    line.iter().all(|b| *b == b'\r' || *b == b'\n')
}

struct ActiveMessage {
    index: usize,
    start_offset: u64,
    header_bytes: Vec<u8>,
    in_headers: bool,
    last_blank_len: u64,
}

fn finalize_message(
    active: ActiveMessage,
    end_offset: u64,
    spans: &mut Vec<MboxMessageSpan>,
    summaries: &mut Vec<MboxMessageSummary>,
) {
    let raw_len = end_offset.saturating_sub(active.start_offset);
    let trimmed_len = raw_len.saturating_sub(active.last_blank_len);
    spans.push(MboxMessageSpan {
        byte_offset: active.start_offset,
        byte_length: trimmed_len,
    });
    summaries.push(build_summary(active.index, &active.header_bytes, trimmed_len));
}

fn build_summary(index: usize, header_bytes: &[u8], size: u64) -> MboxMessageSummary {
    let parsed = MessageParser::default().parse(header_bytes);
    let (subject, from, to, date) = if let Some(msg) = parsed.as_ref() {
        (
            msg.subject()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "(No Subject)".to_string()),
            format_address_list(msg.from()),
            format_address_list(msg.to()),
            msg.date().map(|dt| dt.to_rfc3339()),
        )
    } else {
        ("(No Subject)".to_string(), String::new(), String::new(), None)
    };

    let header_lower = String::from_utf8_lossy(header_bytes).to_ascii_lowercase();
    let has_attachments = header_lower.contains("multipart/mixed")
        || header_lower.contains("multipart/related")
        || header_lower.contains("content-disposition: attachment")
        || header_lower.contains("content-disposition:attachment");

    MboxMessageSummary {
        index,
        subject,
        from,
        to,
        date,
        size,
        has_attachments,
    }
}

fn format_address_list(addr: Option<&Address<'_>>) -> String {
    let Some(addr) = addr else {
        return String::new();
    };
    addr.iter()
        .filter_map(|a| match (a.name(), a.address()) {
            (Some(n), Some(e)) if !n.trim().is_empty() => Some(format!("{} <{}>", n.trim(), e)),
            (_, Some(e)) => Some(e.to_string()),
            (Some(n), None) if !n.trim().is_empty() => Some(n.trim().to_string()),
            _ => None,
        })
        .collect::<Vec<_>>()
        .join(", ")
}

pub fn index_mbox_reader<R: BufRead>(
    reader: &mut R,
) -> Result<(Vec<MboxMessageSpan>, Vec<MboxMessageSummary>, u64), FormatError> {
    let mut spans = Vec::new();
    let mut summaries = Vec::new();
    let mut active: Option<ActiveMessage> = None;

    let mut buf = Vec::with_capacity(4096);
    let mut cursor: u64 = 0;
    let mut prev_was_blank = true;

    loop {
        buf.clear();
        let bytes_read = reader.read_until(b'\n', &mut buf)?;
        if bytes_read == 0 {
            break;
        }

        let line_start = cursor;
        cursor += bytes_read as u64;

        if is_mbox_from_line(&buf, prev_was_blank || active.is_none()) {
            if let Some(prev) = active.take() {
                finalize_message(prev, line_start, &mut spans, &mut summaries);
            }
            active = Some(ActiveMessage {
                index: spans.len(),
                start_offset: cursor,
                header_bytes: Vec::with_capacity(2048),
                in_headers: true,
                last_blank_len: 0,
            });
            prev_was_blank = false;
            continue;
        }

        let blank = is_blank_line(&buf);
        if let Some(ref mut current) = active {
            if current.in_headers {
                if blank {
                    current.in_headers = false;
                    // Append blank line so mail_parser sees end of headers
                    if current.header_bytes.len() < MAX_HEADER_CAPTURE_BYTES {
                        current.header_bytes.extend_from_slice(b"\r\n");
                    }
                } else if current.header_bytes.len() < MAX_HEADER_CAPTURE_BYTES {
                    let remaining = MAX_HEADER_CAPTURE_BYTES - current.header_bytes.len();
                    let take = buf.len().min(remaining);
                    current.header_bytes.extend_from_slice(&buf[..take]);
                }
            }
            current.last_blank_len = if blank { bytes_read as u64 } else { 0 };
        }

        prev_was_blank = blank;
    }

    if let Some(last) = active.take() {
        finalize_message(last, cursor, &mut spans, &mut summaries);
    }

    Ok((spans, summaries, cursor))
}

pub fn read_message(
    index: &MboxArchiveIndex,
    message_index: usize,
    ctx: &mut ParseContext,
) -> Result<EmailDocument, FormatError> {
    let span = index.spans.get(message_index).ok_or_else(|| {
        FormatError::Parse(format!(
            "Message index {message_index} is out of bounds (total {})",
            index.spans.len()
        ))
    })?;

    let raw_bytes = match &index.source {
        MboxSource::File(path) => {
            let mut file = File::open(path)?;
            file.seek(SeekFrom::Start(span.byte_offset))?;
            let mut buf = vec![0u8; span.byte_length as usize];
            file.read_exact(&mut buf)?;
            buf
        }
        MboxSource::Memory(bytes) => {
            let start = span.byte_offset as usize;
            let end = start.saturating_add(span.byte_length as usize).min(bytes.len());
            bytes[start..end].to_vec()
        }
    };

    let unescaped = unescape_mbox_from_lines(&raw_bytes);
    let message = MessageParser::default()
        .parse(&unescaped)
        .ok_or_else(|| FormatError::Parse("Failed to parse MBOX message".to_string()))?;

    Ok(super::eml::parse_mail_message(&message, "mbox", ctx))
}

fn unescape_mbox_from_lines(bytes: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(bytes.len());
    for line in bytes.split_inclusive(|b| *b == b'\n') {
        let mut gt_count = 0usize;
        while gt_count < line.len() && line[gt_count] == b'>' {
            gt_count += 1;
        }
        if gt_count > 0 && line[gt_count..].starts_with(b"From ") {
            out.extend_from_slice(&line[1..]);
        } else {
            out.extend_from_slice(line);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use tempfile::NamedTempFile;

    #[test]
    fn indexes_and_lazily_reads_mbox_messages() {
        let mbox_data = concat!(
            "From alice@example.com Tue Dec 01 10:00:00 2026\r\n",
            "From: Alice <alice@example.com>\r\n",
            "To: Bob <bob@example.com>\r\n",
            "Subject: =?UTF-8?Q?First_MBOX_=E2=9C=93?=\r\n",
            "Date: Tue, 01 Dec 2026 10:00:00 +0000\r\n",
            "\r\n",
            "Hello Bob,\r\n",
            ">From the desk of Alice.\r\n",
            "From inside body without preceding blank line should not split.\r\n",
            "\r\n",
            "From carol@example.com Wed Dec 02 12:30:00 2026\r\n",
            "From: Carol <carol@example.com>\r\n",
            "To: Bob <bob@example.com>\r\n",
            "Subject: Second with attachment\r\n",
            "MIME-Version: 1.0\r\n",
            "Content-Type: multipart/mixed; boundary=\"B1\"\r\n",
            "\r\n",
            "--B1\r\n",
            "Content-Type: text/plain\r\n\r\n",
            "Body two\r\n",
            "--B1\r\n",
            "Content-Type: text/plain; name=\"info.txt\"\r\n",
            "Content-Disposition: attachment; filename=\"info.txt\"\r\n\r\n",
            "hello attachment\r\n",
            "--B1--\r\n"
        );

        let mut tmp = NamedTempFile::new().unwrap();
        tmp.write_all(mbox_data.as_bytes()).unwrap();
        tmp.flush().unwrap();

        let mut ctx = ParseContext::new(Some(tmp.path()));
        let ParsedDocument::Mailbox(doc) = MboxHandler.parse_file(tmp.path(), &mut ctx).unwrap() else {
            panic!("expected mailbox document");
        };

        assert_eq!(doc.total_messages, 2);
        assert_eq!(doc.messages[0].subject, "First MBOX ✓");
        assert_eq!(doc.messages[0].from, "Alice <alice@example.com>");
        assert!(!doc.messages[0].has_attachments);

        assert_eq!(doc.messages[1].subject, "Second with attachment");
        assert!(doc.messages[1].has_attachments);

        let (_, index) = ctx.registered_mbox_index.as_ref().unwrap();

        let mut msg_ctx0 = ParseContext::new(None);
        let email0 = read_message(index, 0, &mut msg_ctx0).unwrap();
        assert_eq!(email0.source_format, "mbox");
        let body0 = email0.body_text.unwrap();
        assert!(body0.contains("From the desk of Alice."));
        assert!(body0.contains("From inside body without preceding blank line"));

        let mut msg_ctx1 = ParseContext::new(None);
        let email1 = read_message(index, 1, &mut msg_ctx1).unwrap();
        assert_eq!(email1.attachments.len(), 1);
        assert_eq!(email1.attachments[0].filename, "info.txt");
        assert_eq!(msg_ctx1.registered_attachments.len(), 1);
    }

    #[test]
    fn sniffs_mbox_without_false_positive_on_eml() {
        assert!(MboxHandler.sniff(b"From sender@example.com Mon Jan 01 00:00:00 2026\nFrom: sender@example.com\n"));
        assert!(!MboxHandler.sniff(b"From: sender@example.com\nSubject: Hi\n"));
    }
}
