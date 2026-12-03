use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct EmailAddress {
    pub name: Option<String>,
    pub email: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct EmailHeader {
    pub name: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct InlineAsset {
    pub cid: String,
    pub mime_type: String,
    pub data_uri: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct EmailAttachmentMeta {
    pub id: String,
    pub filename: String,
    pub mime_type: String,
    pub size: usize,
    pub is_inline: bool,
    pub previewable: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct EmailDocument {
    pub source_format: String,
    pub subject: String,
    pub from: Vec<EmailAddress>,
    pub to: Vec<EmailAddress>,
    pub cc: Vec<EmailAddress>,
    pub bcc: Vec<EmailAddress>,
    pub reply_to: Vec<EmailAddress>,
    pub date: Option<String>,
    pub message_id: Option<String>,
    pub headers: Vec<EmailHeader>,
    pub body_html: Option<String>,
    pub body_text: Option<String>,
    pub inline_assets: Vec<InlineAsset>,
    pub attachments: Vec<EmailAttachmentMeta>,
}

pub fn is_previewable_attachment(filename: &str, mime_type: &str) -> bool {
    let lower_mime = mime_type.to_ascii_lowercase();
    if lower_mime.starts_with("image/")
        || lower_mime == "message/rfc822"
        || lower_mime == "text/markdown"
        || lower_mime == "application/vnd.ms-outlook"
        || lower_mime == "application/mbox"
        || lower_mime == "application/json"
        || lower_mime == "text/yaml"
        || lower_mime == "application/x-yaml"
        || lower_mime == "application/xml"
        || lower_mime == "text/xml"
        || lower_mime == "text/csv"
        || lower_mime == "text/tab-separated-values"
        || lower_mime == "text/plain"
    {
        return true;
    }

    let lower_name = filename.to_ascii_lowercase();
    lower_name.ends_with(".md")
        || lower_name.ends_with(".markdown")
        || lower_name.ends_with(".eml")
        || lower_name.ends_with(".msg")
        || lower_name.ends_with(".mbox")
        || lower_name.ends_with(".mbx")
        || lower_name.ends_with(".json")
        || lower_name.ends_with(".yaml")
        || lower_name.ends_with(".yml")
        || lower_name.ends_with(".xml")
        || lower_name.ends_with(".csv")
        || lower_name.ends_with(".tsv")
        || lower_name.ends_with(".txt")
        || lower_name.ends_with(".log")
        || lower_name.ends_with(".png")
        || lower_name.ends_with(".jpg")
        || lower_name.ends_with(".jpeg")
        || lower_name.ends_with(".gif")
        || lower_name.ends_with(".webp")
        || lower_name.ends_with(".svg")
}
