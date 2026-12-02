export interface FrontmatterEntry {
  key: string;
  value: string;
}

export interface TocHeading {
  level: number;
  text: string;
  slug: string;
}

export interface MarkdownDocument {
  kind: "markdown";
  raw: string;
  body: string;
  frontmatter: FrontmatterEntry[];
  toc: TocHeading[];
  base_dir: string | null;
  encoding: string;
  line_count: number;
  word_count: number;
}

export interface EmailAddress {
  name: string | null;
  email: string;
}

export interface EmailHeader {
  name: string;
  value: string;
}

export interface InlineAsset {
  cid: string;
  mime_type: string;
  data_uri: string;
}

export interface EmailAttachmentMeta {
  id: string;
  filename: string;
  mime_type: string;
  size: number;
  is_inline: boolean;
  previewable: boolean;
}

export interface EmailDocument {
  kind: "email";
  source_format: string;
  subject: string;
  from: EmailAddress[];
  to: EmailAddress[];
  cc: EmailAddress[];
  bcc: EmailAddress[];
  reply_to: EmailAddress[];
  date: string | null;
  message_id: string | null;
  headers: EmailHeader[];
  body_html: string | null;
  body_text: string | null;
  inline_assets: InlineAsset[];
  attachments: EmailAttachmentMeta[];
}

export interface ImagePreviewDocument {
  kind: "image_preview";
  mime_type: string;
  data_uri: string;
}

export interface MboxMessageSummary {
  index: number;
  subject: string;
  from: string;
  to: string;
  date: string | null;
  size: number;
  has_attachments: boolean;
}

export interface MailboxDocument {
  kind: "mailbox";
  archive_id: string;
  total_messages: number;
  total_bytes: number;
  messages: MboxMessageSummary[];
}

export type StructuredFormat = "json" | "yaml" | "xml" | "csv" | "tsv";

export interface TabularData {
  delimiter: string;
  headers: string[];
  rows: string[][];
  total_rows: number;
  total_columns: number;
}

export interface StructuredDataDocument {
  kind: "structured_data";
  format: StructuredFormat;
  raw: string;
  encoding: string;
  line_count: number;
  parse_error: string | null;
  table: TabularData | null;
  pretty_raw: string | null;
}

export interface LogLevelCounts {
  error: number;
  warn: number;
  info: number;
  debug: number;
}

export interface PlainTextDocument {
  kind: "plain_text";
  file_id: string | null;
  is_log: boolean;
  encoding: string;
  total_lines: number;
  is_chunked: boolean;
  chunk_size: number;
  lines: string[];
  log_counts: LogLevelCounts;
}

export interface TextChunkResponse {
  start_line: number;
  lines: string[];
}

export interface FilteredTextLine {
  line_number: number;
  text: string;
}

export interface FilteredTextResponse {
  total_matches: number;
  truncated: boolean;
  matches: FilteredTextLine[];
}

export type ParsedDocument =
  | MarkdownDocument
  | EmailDocument
  | MailboxDocument
  | StructuredDataDocument
  | PlainTextDocument
  | ImagePreviewDocument;

export interface OpenedFileResponse {
  path: string | null;
  title: string;
  file_size: number;
  modified_ms: number | null;
  format_id: string;
  document:
    | MarkdownDocument
    | EmailDocument
    | MailboxDocument
    | StructuredDataDocument
    | PlainTextDocument;
}

export type AttachmentPreviewResponse =
  | {
      preview_kind: "document";
      response: OpenedFileResponse;
    }
  | {
      preview_kind: "image";
      title: string;
      mime_type: string;
      data_uri: string;
      file_size: number;
    };

export interface ExtensionStatus {
  ext: string;
  mime_type: string;
  display_name: string;
  group: string;
  registered_open_with: boolean;
  is_default: boolean | null;
  current_default_label: string | null;
}

export interface OsIntegrationStatus {
  platform: string;
  exe_path: string;
  is_registered: boolean;
  can_set_default_directly: boolean;
  guidance: string;
  extensions: ExtensionStatus[];
}

export interface TabItem {
  id: string;
  path: string | null;
  title: string;
  fileSize: number;
  modifiedMs: number | null;
  formatId: string;
  document: ParsedDocument;
  hasExternalUpdate: boolean;
}

export type ThemeMode = "system" | "light" | "dark";
