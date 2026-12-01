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

export type ParsedDocument =
  | MarkdownDocument
  | EmailDocument
  | ImagePreviewDocument;

export interface OpenedFileResponse {
  path: string | null;
  title: string;
  file_size: number;
  modified_ms: number | null;
  format_id: string;
  document: MarkdownDocument | EmailDocument;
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
