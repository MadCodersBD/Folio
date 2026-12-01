use std::collections::HashMap;
use std::path::Path;

use serde::Serialize;

use super::{decode_text_bytes, FormatError, FormatHandler, ParseContext, ParsedDocument};

#[derive(Debug, Clone, Serialize)]
pub struct FrontmatterEntry {
    pub key: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct TocHeading {
    pub level: u8,
    pub text: String,
    pub slug: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct MarkdownDocument {
    pub raw: String,
    pub body: String,
    pub frontmatter: Vec<FrontmatterEntry>,
    pub toc: Vec<TocHeading>,
    pub base_dir: Option<String>,
    pub encoding: String,
    pub line_count: usize,
    pub word_count: usize,
}

pub struct MarkdownHandler;

impl FormatHandler for MarkdownHandler {
    fn id(&self) -> &'static str {
        "markdown"
    }

    fn display_name(&self) -> &'static str {
        "Markdown Document"
    }

    fn extensions(&self) -> &'static [&'static str] {
        &["md", "markdown", "mdown", "mkd"]
    }

    fn parse(
        &self,
        path: Option<&Path>,
        bytes: &[u8],
        _ctx: &mut ParseContext,
    ) -> Result<ParsedDocument, FormatError> {
        let (raw, encoding) = decode_text_bytes(bytes);
        let normalized = raw.replace("\r\n", "\n");
        let (frontmatter, body) = split_frontmatter(&normalized);
        let toc = extract_toc(&body);
        let line_count = normalized.lines().count().max(1);
        let word_count = body.split_whitespace().count();
        let base_dir = path
            .and_then(|p| p.parent())
            .map(|p| p.to_string_lossy().into_owned());

        Ok(ParsedDocument::Markdown(MarkdownDocument {
            raw,
            body,
            frontmatter,
            toc,
            base_dir,
            encoding,
            line_count,
            word_count,
        }))
    }
}

fn split_frontmatter(text: &str) -> (Vec<FrontmatterEntry>, String) {
    let mut lines = text.lines();
    let Some(first) = lines.next() else {
        return (Vec::new(), String::new());
    };
    if first.trim() != "---" {
        return (Vec::new(), text.to_string());
    }

    let mut yaml_lines = Vec::new();
    let mut found_end = false;
    let mut consumed_bytes = first.len();
    for line in text[first.len()..].split_inclusive('\n') {
        consumed_bytes += line.len();
        let trimmed = line.trim();
        if trimmed == "---" || trimmed == "..." {
            found_end = true;
            break;
        }
        yaml_lines.push(line.trim_end_matches('\n'));
    }

    if !found_end {
        return (Vec::new(), text.to_string());
    }

    let mut entries = Vec::new();
    for line in yaml_lines {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        if let Some((k, v)) = trimmed.split_once(':') {
            let key = k.trim().to_string();
            let value = v
                .trim()
                .trim_matches('"')
                .trim_matches('\'')
                .to_string();
            if !key.is_empty() {
                entries.push(FrontmatterEntry { key, value });
            }
        }
    }

    let body = text[consumed_bytes..].trim_start_matches('\n').to_string();
    (entries, body)
}

fn extract_toc(body: &str) -> Vec<TocHeading> {
    let mut toc = Vec::new();
    let mut slug_counts: HashMap<String, usize> = HashMap::new();
    let mut in_fence = false;
    let mut fence_char = '`';

    for line in body.lines() {
        let trimmed = line.trim_start();
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            let ch = trimmed.chars().next().unwrap_or('`');
            if !in_fence {
                in_fence = true;
                fence_char = ch;
            } else if ch == fence_char {
                in_fence = false;
            }
            continue;
        }
        if in_fence {
            continue;
        }

        let hashes = trimmed.bytes().take_while(|b| *b == b'#').count();
        if (1..=6).contains(&hashes) {
            let rest = &trimmed[hashes..];
            if rest.starts_with(' ') || rest.starts_with('\t') {
                let heading_text = rest
                    .trim()
                    .trim_end_matches('#')
                    .trim()
                    .to_string();
                if !heading_text.is_empty() {
                    let base_slug = github_slug(&heading_text);
                    let count = slug_counts.entry(base_slug.clone()).or_insert(0);
                    let slug = if *count == 0 {
                        base_slug
                    } else {
                        format!("{base_slug}-{}", *count)
                    };
                    *count += 1;

                    toc.push(TocHeading {
                        level: hashes as u8,
                        text: heading_text,
                        slug,
                    });
                }
            }
        }
    }

    toc
}

pub fn github_slug(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut prev_hyphen = false;
    for ch in input.trim().to_lowercase().chars() {
        if ch.is_alphanumeric() {
            out.push(ch);
            prev_hyphen = false;
        } else if ch == ' ' || ch == '-' || ch == '_' {
            if !prev_hyphen && !out.is_empty() {
                out.push('-');
                prev_hyphen = true;
            }
        }
    }
    while out.ends_with('-') {
        out.pop();
    }
    if out.is_empty() {
        "section".to_string()
    } else {
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_frontmatter_and_toc_skipping_code_fences() {
        let md = "---\ntitle: Folio Spec\nauthor: Ada\n---\n# Intro\n\n```bash\n# not a heading\n```\n\n## Details\n\n## Details\n";
        let mut ctx = ParseContext::new(Some(Path::new("/tmp/readme.md")));
        let ParsedDocument::Markdown(doc) = MarkdownHandler
            .parse(Some(Path::new("/tmp/readme.md")), md.as_bytes(), &mut ctx)
            .unwrap()
        else {
            panic!("expected markdown doc");
        };

        assert_eq!(doc.frontmatter.len(), 2);
        assert_eq!(doc.frontmatter[0].key, "title");
        assert_eq!(doc.frontmatter[0].value, "Folio Spec");
        assert!(!doc.body.starts_with("---"));
        assert_eq!(doc.toc.len(), 3);
        assert_eq!(doc.toc[0].slug, "intro");
        assert_eq!(doc.toc[1].slug, "details");
        assert_eq!(doc.toc[2].slug, "details-1");
    }
}
