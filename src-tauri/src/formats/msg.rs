use std::path::Path;

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use msg_parser::Outlook;

use super::email_types::{
    is_previewable_attachment, EmailAddress, EmailAttachmentMeta, EmailDocument, EmailHeader,
    InlineAsset,
};
use super::{CachedAttachment, FormatError, FormatHandler, ParseContext, ParsedDocument};

const OLE2_MAGIC: [u8; 8] = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
const MAX_INLINE_ASSET_BYTES: usize = 10 * 1024 * 1024;

pub struct MsgHandler;

impl FormatHandler for MsgHandler {
    fn id(&self) -> &'static str {
        "msg"
    }

    fn display_name(&self) -> &'static str {
        "Outlook Message (.msg)"
    }

    fn extensions(&self) -> &'static [&'static str] {
        &["msg"]
    }

    fn sniff(&self, bytes: &[u8]) -> bool {
        bytes.starts_with(&OLE2_MAGIC)
    }

    fn parse(
        &self,
        _path: Option<&Path>,
        bytes: &[u8],
        ctx: &mut ParseContext,
    ) -> Result<ParsedDocument, FormatError> {
        let outlook = Outlook::from_slice(bytes)
            .map_err(|e| FormatError::Parse(format!("Failed to parse .msg file: {e:?}")))?;

        let subject = if outlook.subject.trim().is_empty() {
            "(No Subject)".to_string()
        } else {
            outlook.subject.clone()
        };

        let mut from = Vec::new();
        if !outlook.sender.email.is_empty() || !outlook.sender.name.is_empty() {
            from.push(EmailAddress {
                name: non_empty(&outlook.sender.name),
                email: if outlook.sender.email.is_empty() {
                    outlook.sender.name.clone()
                } else {
                    outlook.sender.email.clone()
                },
            });
        }

        let to = outlook
            .to
            .iter()
            .filter(|p| !p.email.is_empty() || !p.name.is_empty())
            .map(|p| EmailAddress {
                name: non_empty(&p.name),
                email: if p.email.is_empty() {
                    p.name.clone()
                } else {
                    p.email.clone()
                },
            })
            .collect();

        let cc = outlook
            .cc
            .iter()
            .filter(|p| !p.email.is_empty() || !p.name.is_empty())
            .map(|p| EmailAddress {
                name: non_empty(&p.name),
                email: if p.email.is_empty() {
                    p.name.clone()
                } else {
                    p.email.clone()
                },
            })
            .collect();

        let bcc = outlook
            .bcc
            .iter()
            .filter(|p| !p.email.is_empty() || !p.name.is_empty())
            .map(|p| EmailAddress {
                name: non_empty(&p.name),
                email: if p.email.is_empty() {
                    p.name.clone()
                } else {
                    p.email.clone()
                },
            })
            .collect();

        let mut headers = parse_raw_transport_headers(&outlook.headers.raw);
        if headers.is_empty() {
            if !outlook.headers.date.is_empty() {
                headers.push(EmailHeader {
                    name: "Date".to_string(),
                    value: outlook.headers.date.clone(),
                });
            }
            if !outlook.headers.message_id.is_empty() {
                headers.push(EmailHeader {
                    name: "Message-ID".to_string(),
                    value: outlook.headers.message_id.clone(),
                });
            }
            if !outlook.headers.content_type.is_empty() {
                headers.push(EmailHeader {
                    name: "Content-Type".to_string(),
                    value: outlook.headers.content_type.clone(),
                });
            }
        }

        let date = non_empty(&outlook.headers.date)
            .or_else(|| non_empty(&outlook.message_delivery_time))
            .or_else(|| non_empty(&outlook.client_submit_time))
            .or_else(|| non_empty(&outlook.creation_time));
        let message_id = non_empty(&outlook.headers.message_id);

        // Body resolution priority: native HTML -> HTML extracted from compressed RTF -> plain text
        let body_html = if !outlook.html.trim().is_empty() {
            Some(outlook.html.clone())
        } else {
            outlook
                .html_from_rtf()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
        };

        let body_text = non_empty(&outlook.body);

        let mut inline_assets = Vec::new();
        let mut attachments = Vec::new();

        for (idx, att) in outlook.attachments.iter().enumerate() {
            let is_embedded_msg = att.is_embedded_message();
            let mut filename = if !att.long_file_name.trim().is_empty() {
                att.long_file_name.clone()
            } else if !att.file_name.trim().is_empty() {
                att.file_name.clone()
            } else if !att.display_name.trim().is_empty() {
                att.display_name.clone()
            } else {
                format!("attachment-{}.bin", idx + 1)
            };

            if is_embedded_msg && !filename.to_ascii_lowercase().ends_with(".msg") {
                filename.push_str(".msg");
            }

            let mime_type = if is_embedded_msg {
                "application/vnd.ms-outlook".to_string()
            } else if !att.mime_tag.trim().is_empty() && att.mime_tag.contains('/') {
                att.mime_tag.clone()
            } else {
                mime_guess::from_path(&filename)
                    .first_or_octet_stream()
                    .essence_str()
                    .to_string()
            };

            let payload = att.payload_bytes.clone();
            let size = payload.len();
            let cid = att
                .content_id
                .trim_matches(|c| c == '<' || c == '>')
                .trim()
                .to_string();
            let is_inline = !cid.is_empty();

            if is_inline && size <= MAX_INLINE_ASSET_BYTES {
                let encoded = BASE64.encode(&payload);
                inline_assets.push(InlineAsset {
                    cid,
                    mime_type: mime_type.clone(),
                    data_uri: format!("data:{mime_type};base64,{encoded}"),
                });
            }

            let previewable = is_embedded_msg || is_previewable_attachment(&filename, &mime_type);
            let id = ctx.register_attachment(CachedAttachment {
                filename: filename.clone(),
                mime_type: mime_type.clone(),
                bytes: payload,
                is_embedded_msg: is_embedded_msg || filename.to_ascii_lowercase().ends_with(".msg"),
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

        Ok(ParsedDocument::Email(EmailDocument {
            source_format: "msg".to_string(),
            subject,
            from,
            to,
            cc,
            bcc,
            reply_to: Vec::new(),
            date,
            message_id,
            headers,
            body_html,
            body_text,
            inline_assets,
            attachments,
        }))
    }
}

fn non_empty(s: &str) -> Option<String> {
    let trimmed = s.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

fn parse_raw_transport_headers(raw: &str) -> Vec<EmailHeader> {
    let mut headers: Vec<EmailHeader> = Vec::new();
    for line in raw.lines() {
        let line = line.trim_end_matches('\r');
        if line.is_empty() {
            break;
        }
        if line.starts_with(' ') || line.starts_with('\t') {
            if let Some(last) = headers.last_mut() {
                last.value.push(' ');
                last.value.push_str(line.trim());
            }
            continue;
        }
        if let Some((name, val)) = line.split_once(':') {
            let name = name.trim();
            if !name.is_empty() {
                headers.push(EmailHeader {
                    name: name.to_string(),
                    value: val.trim().to_string(),
                });
            }
        }
    }
    headers
}
