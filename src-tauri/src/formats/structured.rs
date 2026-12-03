use std::path::Path;

use serde::Serialize;

use super::{decode_text_bytes, FormatError, FormatHandler, ParseContext, ParsedDocument};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum StructuredFormat {
    Json,
    Yaml,
    Xml,
    Csv,
    Tsv,
}

#[derive(Debug, Clone, Serialize)]
pub struct TabularData {
    pub delimiter: String,
    pub headers: Vec<String>,
    pub rows: Vec<Vec<String>>,
    pub total_rows: usize,
    pub total_columns: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct StructuredDataDocument {
    pub format: StructuredFormat,
    pub raw: String,
    pub encoding: String,
    pub line_count: usize,
    pub parse_error: Option<String>,
    pub table: Option<TabularData>,
    pub pretty_raw: Option<String>,
}

pub struct StructuredDataHandler;

impl FormatHandler for StructuredDataHandler {
    fn id(&self) -> &'static str {
        "structured_data"
    }

    fn display_name(&self) -> &'static str {
        "Structured Data"
    }

    fn extensions(&self) -> &'static [&'static str] {
        &["json", "yaml", "yml", "xml", "csv", "tsv"]
    }

    fn sniff(&self, bytes: &[u8]) -> bool {
        let Ok(text) = std::str::from_utf8(bytes) else {
            return false;
        };
        let trimmed = text.trim_start_matches('\u{FEFF}').trim_start();
        if trimmed.starts_with("<?xml") {
            return true;
        }
        if (trimmed.starts_with('{') || trimmed.starts_with('['))
            && serde_json::from_str::<serde_json::Value>(trimmed).is_ok()
        {
            return true;
        }
        false
    }

    fn parse(
        &self,
        path: Option<&Path>,
        bytes: &[u8],
        _ctx: &mut ParseContext,
    ) -> Result<ParsedDocument, FormatError> {
        let (raw, encoding) = decode_text_bytes(bytes);
        let format = detect_format(path, &raw);
        let line_count = raw.lines().count().max(1);

        let mut parse_error: Option<String> = None;
        let mut table: Option<TabularData> = None;
        let mut pretty_raw: Option<String> = None;

        match format {
            StructuredFormat::Json => match serde_json::from_str::<serde_json::Value>(&raw) {
                Ok(val) => {
                    pretty_raw = serde_json::to_string_pretty(&val).ok();
                }
                Err(err) => {
                    parse_error = Some(err.to_string());
                }
            },
            StructuredFormat::Csv => {
                let delimiter = detect_csv_delimiter(&raw);
                let (parsed, err) = parse_delimited(&raw, delimiter);
                table = Some(parsed);
                parse_error = err;
            }
            StructuredFormat::Tsv => {
                let (parsed, err) = parse_delimited(&raw, '\t');
                table = Some(parsed);
                parse_error = err;
            }
            StructuredFormat::Yaml | StructuredFormat::Xml => {}
        }

        Ok(ParsedDocument::StructuredData(StructuredDataDocument {
            format,
            raw,
            encoding,
            line_count,
            parse_error,
            table,
            pretty_raw,
        }))
    }
}

fn detect_format(path: Option<&Path>, raw: &str) -> StructuredFormat {
    if let Some(ext) = path
        .and_then(|p| p.extension())
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
    {
        return match ext.as_str() {
            "json" => StructuredFormat::Json,
            "yaml" | "yml" => StructuredFormat::Yaml,
            "xml" => StructuredFormat::Xml,
            "csv" => StructuredFormat::Csv,
            "tsv" => StructuredFormat::Tsv,
            _ => StructuredFormat::Json,
        };
    }

    let trimmed = raw.trim_start();
    if trimmed.starts_with("<?xml") || trimmed.starts_with('<') {
        StructuredFormat::Xml
    } else {
        StructuredFormat::Json
    }
}

fn detect_csv_delimiter(raw: &str) -> char {
    let mut in_quotes = false;
    let mut has_comma = false;
    let mut has_semicolon = false;

    for ch in raw.chars() {
        if ch == '"' {
            in_quotes = !in_quotes;
        } else if !in_quotes {
            if ch == '\n' || ch == '\r' {
                break;
            }
            if ch == ',' {
                has_comma = true;
            } else if ch == ';' {
                has_semicolon = true;
            }
        }
    }

    if !has_comma && has_semicolon {
        ';'
    } else {
        ','
    }
}

pub fn parse_delimited(raw: &str, delimiter: char) -> (TabularData, Option<String>) {
    let normalized = raw.replace("\r\n", "\n").replace('\r', "\n");
    let mut all_rows: Vec<Vec<String>> = Vec::new();
    let mut current_row: Vec<String> = Vec::new();
    let mut current_field = String::new();
    let mut in_quotes = false;
    let mut field_started_quoted = false;
    let mut chars = normalized.chars().peekable();

    while let Some(ch) = chars.next() {
        if in_quotes {
            if ch == '"' {
                if chars.peek() == Some(&'"') {
                    chars.next();
                    current_field.push('"');
                } else {
                    in_quotes = false;
                }
            } else {
                current_field.push(ch);
            }
        } else if ch == '"' && current_field.is_empty() && !field_started_quoted {
            in_quotes = true;
            field_started_quoted = true;
        } else if ch == delimiter {
            current_row.push(std::mem::take(&mut current_field));
            field_started_quoted = false;
        } else if ch == '\n' {
            current_row.push(std::mem::take(&mut current_field));
            all_rows.push(std::mem::take(&mut current_row));
            field_started_quoted = false;
        } else {
            current_field.push(ch);
        }
    }

    let parse_error = if in_quotes {
        Some("Unclosed quoted field in delimited input".to_string())
    } else {
        None
    };

    if !current_field.is_empty() || !current_row.is_empty() || field_started_quoted {
        current_row.push(current_field);
        all_rows.push(current_row);
    }

    // Remove a single trailing empty line artifact when the file ends with a newline
    if matches!(all_rows.last(), Some(row) if row.len() == 1 && row[0].is_empty()) && all_rows.len() > 1
    {
        all_rows.pop();
    }

    if all_rows.is_empty() {
        return (
            TabularData {
                delimiter: delimiter.to_string(),
                headers: Vec::new(),
                rows: Vec::new(),
                total_rows: 0,
                total_columns: 0,
            },
            parse_error,
        );
    }

    let total_columns = all_rows.iter().map(|r| r.len()).max().unwrap_or(0);
    let raw_headers = all_rows.remove(0);
    let mut headers = Vec::with_capacity(total_columns);
    for idx in 0..total_columns {
        let cell = raw_headers.get(idx).map(|s| s.trim()).unwrap_or("");
        if cell.is_empty() {
            headers.push(format!("Column {}", idx + 1));
        } else {
            headers.push(cell.to_string());
        }
    }

    for row in &mut all_rows {
        if row.len() < total_columns {
            row.resize(total_columns, String::new());
        }
    }

    let total_rows = all_rows.len();
    (
        TabularData {
            delimiter: delimiter.to_string(),
            headers,
            rows: all_rows,
            total_rows,
            total_columns,
        },
        parse_error,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_valid_and_invalid_json() {
        let mut ctx = ParseContext::new(Some(Path::new("config.json")));
        let ParsedDocument::StructuredData(ok_doc) = StructuredDataHandler
            .parse(
                Some(Path::new("config.json")),
                br#"{"name":"folio","version":2}"#,
                &mut ctx,
            )
            .unwrap()
        else {
            panic!("expected structured data");
        };
        assert_eq!(ok_doc.format, StructuredFormat::Json);
        assert!(ok_doc.parse_error.is_none());
        assert!(ok_doc.pretty_raw.as_deref().unwrap().contains('\n'));

        let ParsedDocument::StructuredData(bad_doc) = StructuredDataHandler
            .parse(Some(Path::new("bad.json")), br#"{"broken": }"#, &mut ctx)
            .unwrap()
        else {
            panic!("expected structured data");
        };
        assert!(bad_doc.parse_error.is_some());
        assert!(bad_doc.pretty_raw.is_none());
    }

    #[test]
    fn parses_rfc4180_csv_with_quotes_newlines_and_ragged_rows() {
        let csv_bytes = b"name,note,score\r\n\"Ada, Lovelace\",\"Line 1\n\"\"Quoted\"\"\",99\r\nBob,Simple\r\n";
        let mut ctx = ParseContext::new(Some(Path::new("data.csv")));
        let ParsedDocument::StructuredData(doc) = StructuredDataHandler
            .parse(Some(Path::new("data.csv")), csv_bytes, &mut ctx)
            .unwrap()
        else {
            panic!("expected structured data");
        };

        assert_eq!(doc.format, StructuredFormat::Csv);
        assert!(doc.parse_error.is_none());
        let table = doc.table.unwrap();
        assert_eq!(table.delimiter, ",");
        assert_eq!(table.headers, vec!["name", "note", "score"]);
        assert_eq!(table.total_rows, 2);
        assert_eq!(table.total_columns, 3);
        assert_eq!(table.rows[0][0], "Ada, Lovelace");
        assert_eq!(table.rows[0][1], "Line 1\n\"Quoted\"");
        assert_eq!(table.rows[1], vec!["Bob", "Simple", ""]);
    }

    #[test]
    fn falls_back_to_semicolon_csv_and_parses_tsv_yaml_xml() {
        let mut ctx = ParseContext::new(None);
        let ParsedDocument::StructuredData(semi) = StructuredDataHandler
            .parse(Some(Path::new("eu.csv")), b"a;b\n1;2\n", &mut ctx)
            .unwrap()
        else {
            panic!("expected csv");
        };
        assert_eq!(semi.table.as_ref().unwrap().delimiter, ";");
        assert_eq!(semi.table.as_ref().unwrap().rows[0], vec!["1", "2"]);

        let ParsedDocument::StructuredData(tsv) = StructuredDataHandler
            .parse(Some(Path::new("table.tsv")), b"col1\tcol2\nv1\tv2\n", &mut ctx)
            .unwrap()
        else {
            panic!("expected tsv");
        };
        assert_eq!(tsv.format, StructuredFormat::Tsv);
        assert_eq!(tsv.table.unwrap().delimiter, "\t");

        let ParsedDocument::StructuredData(yaml) = StructuredDataHandler
            .parse(Some(Path::new("app.yml")), b"key: value\n", &mut ctx)
            .unwrap()
        else {
            panic!("expected yaml");
        };
        assert_eq!(yaml.format, StructuredFormat::Yaml);

        let ParsedDocument::StructuredData(xml) = StructuredDataHandler
            .parse(Some(Path::new("doc.xml")), b"<?xml version=\"1.0\"?><root/>", &mut ctx)
            .unwrap()
        else {
            panic!("expected xml");
        };
        assert_eq!(xml.format, StructuredFormat::Xml);
    }
}
