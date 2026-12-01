use std::path::Path;

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use mail_parser::{Address, HeaderValue, Message, MessageParser, MimeHeaders};

use super::email_types::{
    is_previewable_attachment, EmailAddress, EmailAttachmentMeta, EmailDocument, EmailHeader,
    InlineAsset,
};
use super::{CachedAttachment, FormatError, FormatHandler, ParseContext, ParsedDocument};

const MAX_INLINE_ASSET_BYTES: usize = 10 * 1024 * 1024;

pub struct EmlHandler;

impl FormatHandler for EmlHandler {
    fn id(&self) -> &'static str {
        "eml"
    }

    fn display_name(&self) -> &'static str {
        "Email Message (.eml)"
    }

    fn extensions(&self) -> &'static [&'static str] {
        &["eml"]
    }

    fn sniff(&self, bytes: &[u8]) -> bool {
        let prefix = std::str::from_utf8(&bytes[..bytes.len().min(2048)]).unwrap_or("");
        let lower = prefix.to_ascii_lowercase();
        let has_from = lower.contains("\nfrom:") || lower.starts_with("from:");
        let has_subject_or_mime =
            lower.contains("\nsubject:") || lower.contains("\nmime-version:") || lower.contains("\ndate:");
        has_from && has_subject_or_mime
    }

    fn parse(
        &self,
        _path: Option<&Path>,
        bytes: &[u8],
        ctx: &mut ParseContext,
    ) -> Result<ParsedDocument, FormatError> {
        let message = MessageParser::default()
            .parse(bytes)
            .ok_or_else(|| FormatError::Parse("Invalid or corrupted .eml message".to_string()))?;

        Ok(ParsedDocument::Email(parse_mail_message(&message, "eml", ctx)))
    }
}

pub fn parse_mail_message(
    message: &Message<'_>,
    source_format: &str,
    ctx: &mut ParseContext,
) -> EmailDocument {
    let subject = message.subject().unwrap_or("(No Subject)").to_string();
    let from = map_address(message.from());
    let to = map_address(message.to());
    let cc = map_address(message.cc());
    let bcc = map_address(message.bcc());
    let reply_to = map_address(message.reply_to());
    let date = message.date().map(|dt| dt.to_rfc3339());
    let message_id = message.message_id().map(|id| id.to_string());

    let headers = message
        .headers()
        .iter()
        .map(|h| EmailHeader {
            name: h.name().to_string(),
            value: format_header_value(h.value()),
        })
        .collect();

    let body_html = if message.html_body_count() > 0 {
        let joined = (0..message.html_body_count())
            .filter_map(|i| message.body_html(i))
            .map(|c| c.into_owned())
            .collect::<Vec<_>>()
            .join("\n");
        if joined.trim().is_empty() {
            None
        } else {
            Some(joined)
        }
    } else {
        None
    };

    let body_text = if message.text_body_count() > 0 {
        let joined = (0..message.text_body_count())
            .filter_map(|i| message.body_text(i))
            .map(|c| c.into_owned())
            .collect::<Vec<_>>()
            .join("\n");
        if joined.trim().is_empty() {
            None
        } else {
            Some(joined)
        }
    } else {
        None
    };

    let mut inline_assets = Vec::new();
    let mut attachments = Vec::new();

    for (idx, part) in message.attachments().enumerate() {
        let raw_bytes = part.contents().to_vec();
        let size = raw_bytes.len();
        let filename = part
            .attachment_name()
            .map(|s| s.to_string())
            .unwrap_or_else(|| {
                let ext = part
                    .content_type()
                    .and_then(|ct| ct.subtype())
                    .unwrap_or("bin");
                format!("attachment-{}.{}", idx + 1, ext)
            });

        let mime_type = part
            .content_type()
            .map(|ct| match ct.subtype() {
                Some(sub) => format!("{}/{}", ct.ctype(), sub),
                None => ct.ctype().to_string(),
            })
            .unwrap_or_else(|| {
                mime_guess::from_path(&filename)
                    .first_or_octet_stream()
                    .essence_str()
                    .to_string()
            });

        let content_id = part
            .content_id()
            .map(|cid| cid.trim_matches(|c| c == '<' || c == '>').to_string())
            .filter(|cid| !cid.is_empty());

        let is_inline = content_id.is_some();

        if let Some(cid) = content_id {
            if size <= MAX_INLINE_ASSET_BYTES {
                let encoded = BASE64.encode(&raw_bytes);
                inline_assets.push(InlineAsset {
                    cid,
                    mime_type: mime_type.clone(),
                    data_uri: format!("data:{mime_type};base64,{encoded}"),
                });
            }
        }

        let previewable = is_previewable_attachment(&filename, &mime_type);
        let id = ctx.register_attachment(CachedAttachment {
            filename: filename.clone(),
            mime_type: mime_type.clone(),
            bytes: raw_bytes,
            is_embedded_msg: false,
        });

        attachments.push(EmailAttachmentMeta {
            id,
            filename,
            mime_type,
            size,
            is_inline,
            previewable,
        });
    }

    EmailDocument {
        source_format: source_format.to_string(),
        subject,
        from,
        to,
        cc,
        bcc,
        reply_to,
        date,
        message_id,
        headers,
        body_html,
        body_text,
        inline_assets,
        attachments,
    }
}

fn map_address(addr: Option<&Address<'_>>) -> Vec<EmailAddress> {
    let Some(addr) = addr else {
        return Vec::new();
    };
    addr.iter()
        .filter_map(|a| {
            let email = a.address()?.to_string();
            Some(EmailAddress {
                name: a.name().map(|n| n.to_string()),
                email,
            })
        })
        .collect()
}

fn format_header_value(value: &HeaderValue<'_>) -> String {
    match value {
        HeaderValue::Address(addr) => addr
            .iter()
            .filter_map(|a| match (a.name(), a.address()) {
                (Some(n), Some(e)) => Some(format!("{n} <{e}>")),
                (None, Some(e)) => Some(e.to_string()),
                _ => None,
            })
            .collect::<Vec<_>>()
            .join(", "),
        HeaderValue::Text(t) => t.to_string(),
        HeaderValue::TextList(list) => list.join(", "),
        HeaderValue::DateTime(dt) => dt.to_rfc3339(),
        HeaderValue::ContentType(ct) => match ct.subtype() {
            Some(s) => format!("{}/{}", ct.ctype(), s),
            None => ct.ctype().to_string(),
        },
        HeaderValue::Received(r) => format!("{r:?}"),
        HeaderValue::Empty => String::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_multipart_eml_with_inline_cid_and_attachment() {
        let raw = concat!(
            "From: Alice <alice@example.com>\r\n",
            "To: Bob <bob@example.com>\r\n",
            "Subject: =?UTF-8?Q?Hello_Folio_=E2=9C=93?=\r\n",
            "Date: Tue, 01 Dec 2026 10:00:00 +0000\r\n",
            "MIME-Version: 1.0\r\n",
            "Content-Type: multipart/mixed; boundary=\"MIXED\"\r\n\r\n",
            "--MIXED\r\n",
            "Content-Type: multipart/related; boundary=\"REL\"\r\n\r\n",
            "--REL\r\n",
            "Content-Type: text/html; charset=utf-8\r\n\r\n",
            "<html><body><p>Hi Bob</p><img src=\"cid:logo123\"/></body></html>\r\n",
            "--REL\r\n",
            "Content-Type: image/png\r\n",
            "Content-ID: <logo123>\r\n",
            "Content-Transfer-Encoding: base64\r\n\r\n",
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==\r\n",
            "--REL--\r\n",
            "--MIXED\r\n",
            "Content-Type: text/plain; name=\"notes.txt\"\r\n",
            "Content-Disposition: attachment; filename=\"notes.txt\"\r\n\r\n",
            "Attached note content\r\n",
            "--MIXED--\r\n"
        );

        let mut ctx = ParseContext::new(Some(Path::new("sample.eml")));
        let ParsedDocument::Email(doc) = EmlHandler
            .parse(Some(Path::new("sample.eml")), raw.as_bytes(), &mut ctx)
            .unwrap()
        else {
            panic!("expected email");
        };

        assert_eq!(doc.subject, "Hello Folio ✓");
        assert_eq!(doc.from[0].email, "alice@example.com");
        assert_eq!(doc.to[0].email, "bob@example.com");
        assert!(doc.body_html.as_deref().unwrap().contains("cid:logo123"));
        assert_eq!(doc.inline_assets.len(), 1);
        assert_eq!(doc.inline_assets[0].cid, "logo123");
        assert!(doc.attachments.iter().any(|a| a.filename == "notes.txt"));
        assert_eq!(ctx.registered_attachments.len(), 2);
    }
}
