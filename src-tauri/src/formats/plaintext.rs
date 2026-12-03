use std::collections::HashSet;
use std::fs::File;
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use encoding_rs::Encoding;
use regex::RegexBuilder;
use serde::Serialize;

use super::{decode_text_bytes, FormatError, FormatHandler, ParseContext, ParsedDocument};

pub const CHUNK_THRESHOLD_BYTES: u64 = 2 * 1024 * 1024; // 2 MB
pub const CHECKPOINT_INTERVAL: usize = 1000;
pub const INITIAL_CHUNK_LINES: usize = 2000;
const MAX_CHUNK_READ_LINES: usize = 5000;

#[derive(Debug, Clone, Default, Serialize)]
pub struct LogLevelCounts {
    pub error: usize,
    pub warn: usize,
    pub info: usize,
    pub debug: usize,
}

impl LogLevelCounts {
    fn record(&mut self, level: Option<&'static str>) {
        match level {
            Some("error") => self.error += 1,
            Some("warn") => self.warn += 1,
            Some("info") => self.info += 1,
            Some("debug") => self.debug += 1,
            _ => {}
        }
    }

    fn total_hits(&self) -> usize {
        self.error + self.warn + self.info + self.debug
    }
}

#[derive(Debug, Clone)]
pub struct TextFileIndex {
    pub path: PathBuf,
    pub encoding_name: String,
    pub total_lines: usize,
    pub checkpoints: Vec<u64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct PlainTextDocument {
    pub file_id: Option<String>,
    pub is_log: bool,
    pub encoding: String,
    pub total_lines: usize,
    pub is_chunked: bool,
    pub chunk_size: usize,
    pub lines: Vec<String>,
    pub log_counts: LogLevelCounts,
}

#[derive(Debug, Clone, Serialize)]
pub struct TextChunkResponse {
    pub start_line: usize,
    pub lines: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct FilteredTextLine {
    pub line_number: usize,
    pub text: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct FilteredTextResponse {
    pub total_matches: usize,
    pub truncated: bool,
    pub matches: Vec<FilteredTextLine>,
}

pub struct PlainTextHandler;

impl FormatHandler for PlainTextHandler {
    fn id(&self) -> &'static str {
        "plain_text"
    }

    fn display_name(&self) -> &'static str {
        "Plain Text & Logs"
    }

    fn extensions(&self) -> &'static [&'static str] {
        &["txt", "log"]
    }

    fn parse(
        &self,
        path: Option<&Path>,
        bytes: &[u8],
        _ctx: &mut ParseContext,
    ) -> Result<ParsedDocument, FormatError> {
        let (raw, encoding) = decode_text_bytes(bytes);
        let lines = split_lines_preserving_empty(&raw);
        let mut log_counts = LogLevelCounts::default();
        for line in &lines {
            log_counts.record(detect_log_level(line));
        }
        let is_log = is_log_extension(path) || log_counts.total_hits() >= 2;
        let total_lines = lines.len();

        Ok(ParsedDocument::PlainText(PlainTextDocument {
            file_id: None,
            is_log,
            encoding,
            total_lines,
            is_chunked: false,
            chunk_size: total_lines,
            lines,
            log_counts,
        }))
    }

    fn parse_file(
        &self,
        path: &Path,
        ctx: &mut ParseContext,
    ) -> Result<ParsedDocument, FormatError> {
        parse_file_with_threshold(path, CHUNK_THRESHOLD_BYTES, ctx)
    }
}

pub fn parse_file_with_threshold(
    path: &Path,
    threshold_bytes: u64,
    ctx: &mut ParseContext,
) -> Result<ParsedDocument, FormatError> {
    let meta = std::fs::metadata(path)?;
    if meta.len() <= threshold_bytes {
        let bytes = std::fs::read(path)?;
        return PlainTextHandler.parse(Some(path), &bytes, ctx);
    }

    let (encoding_display, encoding_name) = sniff_file_encoding(path)?;
    let encoding = Encoding::for_label(encoding_name.as_bytes()).unwrap_or(encoding_rs::UTF_8);

    let file = File::open(path)?;
    let mut reader = BufReader::with_capacity(64 * 1024, file);

    let mut checkpoints = Vec::new();
    let mut initial_lines = Vec::with_capacity(INITIAL_CHUNK_LINES);
    let mut log_counts = LogLevelCounts::default();
    let mut buf = Vec::with_capacity(4096);
    let mut cursor: u64 = 0;
    let mut line_idx: usize = 0;

    loop {
        buf.clear();
        let read_bytes = reader.read_until(b'\n', &mut buf)?;
        if read_bytes == 0 {
            break;
        }

        if line_idx % CHECKPOINT_INTERVAL == 0 {
            checkpoints.push(cursor);
        }

        let decoded = decode_line_bytes(&buf, encoding, line_idx == 0);
        log_counts.record(detect_log_level(&decoded));

        if initial_lines.len() < INITIAL_CHUNK_LINES {
            initial_lines.push(decoded);
        }

        cursor += read_bytes as u64;
        line_idx += 1;
    }

    if line_idx == 0 {
        checkpoints.push(0);
        initial_lines.push(String::new());
        line_idx = 1;
    }

    let is_log = is_log_extension(Some(path)) || log_counts.total_hits() >= 2;
    let file_id = ctx.register_text_index(TextFileIndex {
        path: path.to_path_buf(),
        encoding_name: encoding.name().to_string(),
        total_lines: line_idx,
        checkpoints,
    });

    Ok(ParsedDocument::PlainText(PlainTextDocument {
        file_id: Some(file_id),
        is_log,
        encoding: encoding_display,
        total_lines: line_idx,
        is_chunked: true,
        chunk_size: INITIAL_CHUNK_LINES,
        lines: initial_lines,
        log_counts,
    }))
}

pub fn read_chunk(
    index: &TextFileIndex,
    start_line: usize,
    line_count: usize,
) -> Result<TextChunkResponse, String> {
    if start_line >= index.total_lines || line_count == 0 {
        return Ok(TextChunkResponse {
            start_line,
            lines: Vec::new(),
        });
    }

    let capped_count = line_count.min(MAX_CHUNK_READ_LINES);
    let cp_idx = (start_line / CHECKPOINT_INTERVAL).min(index.checkpoints.len().saturating_sub(1));
    let cp_offset = index.checkpoints.get(cp_idx).copied().unwrap_or(0);
    let skip_lines = start_line.saturating_sub(cp_idx * CHECKPOINT_INTERVAL);

    let encoding =
        Encoding::for_label(index.encoding_name.as_bytes()).unwrap_or(encoding_rs::UTF_8);

    let mut file =
        File::open(&index.path).map_err(|e| format!("Failed to open '{}': {e}", index.path.display()))?;
    file.seek(SeekFrom::Start(cp_offset))
        .map_err(|e| format!("Failed to seek '{}': {e}", index.path.display()))?;

    let mut reader = BufReader::with_capacity(64 * 1024, file);
    let mut buf = Vec::with_capacity(4096);

    for _ in 0..skip_lines {
        buf.clear();
        if reader.read_until(b'\n', &mut buf).map_err(|e| e.to_string())? == 0 {
            return Ok(TextChunkResponse {
                start_line,
                lines: Vec::new(),
            });
        }
    }

    let mut lines = Vec::with_capacity(capped_count);
    for idx in 0..capped_count {
        buf.clear();
        if reader.read_until(b'\n', &mut buf).map_err(|e| e.to_string())? == 0 {
            break;
        }
        lines.push(decode_line_bytes(
            &buf,
            encoding,
            start_line + idx == 0,
        ));
    }

    Ok(TextChunkResponse { start_line, lines })
}

pub fn filter_file(
    index: &TextFileIndex,
    query: &str,
    is_regex: bool,
    case_sensitive: bool,
    levels: &[String],
    max_matches: usize,
) -> Result<FilteredTextResponse, String> {
    let regex = if is_regex && !query.is_empty() {
        let compiled = RegexBuilder::new(query)
            .case_insensitive(!case_sensitive)
            .build()
            .map_err(|e| format!("Invalid regular expression: {e}"))?;
        Some(compiled)
    } else {
        None
    };

    let level_filter: HashSet<String> = levels
        .iter()
        .map(|s| s.trim().to_ascii_lowercase())
        .filter(|s| !s.is_empty())
        .collect();

    let query_lower = if !is_regex && !case_sensitive && !query.is_empty() {
        Some(query.to_lowercase())
    } else {
        None
    };

    let encoding =
        Encoding::for_label(index.encoding_name.as_bytes()).unwrap_or(encoding_rs::UTF_8);
    let file =
        File::open(&index.path).map_err(|e| format!("Failed to open '{}': {e}", index.path.display()))?;
    let mut reader = BufReader::with_capacity(64 * 1024, file);
    let mut buf = Vec::with_capacity(4096);

    let mut matches = Vec::new();
    let mut total_matches = 0usize;
    let mut line_idx = 0usize;

    loop {
        buf.clear();
        let n = reader.read_until(b'\n', &mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        let line = decode_line_bytes(&buf, encoding, line_idx == 0);
        line_idx += 1;

        if !level_filter.is_empty() {
            match detect_log_level(&line) {
                Some(lvl) if level_filter.contains(lvl) => {}
                _ => continue,
            }
        }

        let text_matches = if query.is_empty() {
            true
        } else if let Some(ref re) = regex {
            re.is_match(&line)
        } else if case_sensitive {
            line.contains(query)
        } else if let Some(ref needle) = query_lower {
            line.to_lowercase().contains(needle)
        } else {
            true
        };

        if text_matches {
            total_matches += 1;
            if matches.len() < max_matches {
                matches.push(FilteredTextLine {
                    line_number: line_idx,
                    text: line,
                });
            }
        }
    }

    Ok(FilteredTextResponse {
        total_matches,
        truncated: total_matches > matches.len(),
        matches,
    })
}

pub fn detect_log_level(line: &str) -> Option<&'static str> {
    // Limit scan to the prefix where log timestamps and level tokens appear.
    let mut prefix_end = line.len().min(200);
    while prefix_end > 0 && !line.is_char_boundary(prefix_end) {
        prefix_end -= 1;
    }
    let prefix = &line[..prefix_end];

    for token in prefix.split(|c: char| !c.is_ascii_alphanumeric()) {
        if token.is_empty() {
            continue;
        }
        if token.eq_ignore_ascii_case("ERROR")
            || token.eq_ignore_ascii_case("ERR")
            || token.eq_ignore_ascii_case("FATAL")
            || token.eq_ignore_ascii_case("CRITICAL")
            || token.eq_ignore_ascii_case("CRIT")
            || token.eq_ignore_ascii_case("SEVERE")
        {
            return Some("error");
        }
        if token.eq_ignore_ascii_case("WARN") || token.eq_ignore_ascii_case("WARNING") {
            return Some("warn");
        }
        if token.eq_ignore_ascii_case("INFO") || token.eq_ignore_ascii_case("NOTICE") {
            return Some("info");
        }
        if token.eq_ignore_ascii_case("DEBUG")
            || token.eq_ignore_ascii_case("TRACE")
            || token.eq_ignore_ascii_case("VERBOSE")
        {
            return Some("debug");
        }
    }
    None
}

fn is_log_extension(path: Option<&Path>) -> bool {
    path.and_then(|p| p.extension())
        .and_then(|e| e.to_str())
        .map(|s| s.eq_ignore_ascii_case("log"))
        .unwrap_or(false)
}

fn split_lines_preserving_empty(raw: &str) -> Vec<String> {
    let mut lines: Vec<String> = raw
        .split('\n')
        .map(|l| l.strip_suffix('\r').unwrap_or(l).to_string())
        .collect();
    if lines.len() > 1 && lines.last().map(|l| l.is_empty()).unwrap_or(false) {
        lines.pop();
    }
    if lines.is_empty() {
        lines.push(String::new());
    }
    lines
}

fn sniff_file_encoding(path: &Path) -> Result<(String, String), FormatError> {
    let mut file = File::open(path)?;
    let mut sample = vec![0u8; 8192];
    let n = file.read(&mut sample)?;
    let slice = &sample[..n];

    if slice.starts_with(&[0xEF, 0xBB, 0xBF]) {
        return Ok(("UTF-8 (BOM)".to_string(), "utf-8".to_string()));
    }
    if std::str::from_utf8(slice).is_ok() {
        return Ok(("UTF-8".to_string(), "utf-8".to_string()));
    }
    let mut detector = chardetng::EncodingDetector::new();
    detector.feed(slice, n < sample.len());
    let enc = detector.guess(None, true);
    Ok((enc.name().to_string(), enc.name().to_string()))
}

fn decode_line_bytes(raw_line: &[u8], encoding: &'static Encoding, is_first_line: bool) -> String {
    let mut slice = raw_line;
    if slice.ends_with(b"\n") {
        slice = &slice[..slice.len() - 1];
    }
    if slice.ends_with(b"\r") {
        slice = &slice[..slice.len() - 1];
    }
    if is_first_line && slice.starts_with(&[0xEF, 0xBB, 0xBF]) {
        slice = &slice[3..];
    }
    let (cow, _, _) = encoding.decode(slice);
    cow.into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use tempfile::NamedTempFile;

    #[test]
    fn detects_log_levels_and_parses_small_log() {
        assert_eq!(detect_log_level("2026-12-02 [ERROR] db failed"), Some("error"));
        assert_eq!(detect_log_level("WARN: slow query"), Some("warn"));
        assert_eq!(detect_log_level("2026 INFO startup complete"), Some("info"));
        assert_eq!(detect_log_level("[debug] trace id=1"), Some("debug"));
        assert_eq!(detect_log_level("ERRORS_COUNT=0 normal line"), None);

        let log_body = "2026-12-02 INFO Booting\n2026-12-02 WARN Cache cold\n2026-12-02 ERROR Disk full\n";
        let mut ctx = ParseContext::new(Some(Path::new("app.log")));
        let ParsedDocument::PlainText(doc) = PlainTextHandler
            .parse(Some(Path::new("app.log")), log_body.as_bytes(), &mut ctx)
            .unwrap()
        else {
            panic!("expected plain text doc");
        };

        assert!(doc.is_log);
        assert!(!doc.is_chunked);
        assert_eq!(doc.total_lines, 3);
        assert_eq!(doc.log_counts.info, 1);
        assert_eq!(doc.log_counts.warn, 1);
        assert_eq!(doc.log_counts.error, 1);
    }

    #[test]
    fn chunks_large_files_reads_chunks_and_filters() {
        let mut tmp = NamedTempFile::new().unwrap();
        let total = 2500usize;
        for i in 0..total {
            let lvl = if i % 500 == 0 {
                "ERROR"
            } else if i % 100 == 0 {
                "WARN"
            } else {
                "INFO"
            };
            writeln!(tmp, "2026-12-02T10:00:00Z [{lvl}] line number {i}").unwrap();
        }
        tmp.flush().unwrap();

        let mut ctx = ParseContext::new(Some(tmp.path()));
        let ParsedDocument::PlainText(doc) = parse_file_with_threshold(tmp.path(), 64, &mut ctx).unwrap()
        else {
            panic!("expected chunked plain text");
        };

        assert!(doc.is_chunked);
        assert!(doc.is_log);
        assert_eq!(doc.total_lines, total);
        assert_eq!(doc.lines.len(), INITIAL_CHUNK_LINES);
        assert_eq!(doc.log_counts.error, 5);
        assert_eq!(doc.log_counts.warn, 20);

        let (_, index) = ctx.registered_text_index.as_ref().unwrap();
        let chunk = read_chunk(index, 2000, 100).unwrap();
        assert_eq!(chunk.start_line, 2000);
        assert_eq!(chunk.lines.len(), 100);
        assert!(chunk.lines[0].contains("line number 2000"));
        assert!(chunk.lines[99].contains("line number 2099"));

        let err_matches = filter_file(
            index,
            "line number 1[05]00",
            true,
            true,
            &["error".to_string()],
            100,
        )
        .unwrap();
        assert_eq!(err_matches.total_matches, 2);
        assert_eq!(err_matches.matches[0].line_number, 1001);
        assert_eq!(err_matches.matches[1].line_number, 1501);

        let bad_regex = filter_file(index, "[unclosed", true, false, &[], 100).unwrap_err();
        assert!(bad_regex.contains("Invalid regular expression"));
    }
}
