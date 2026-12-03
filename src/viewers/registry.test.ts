import { describe, expect, it } from "vitest";
import { getViewerForDocument, VIEWER_REGISTRY } from "./registry";
import type {
  EmailDocument,
  MailboxDocument,
  MarkdownDocument,
  PlainTextDocument,
  StructuredDataDocument,
  StructuredFormat,
} from "../types/document";

describe("VIEWER_REGISTRY", () => {
  it("dispatches all Phase 1 and Phase 2 document kinds to their viewers", () => {
    const mdDoc: MarkdownDocument = {
      kind: "markdown",
      raw: "# Hi",
      body: "# Hi",
      frontmatter: [],
      toc: [],
      base_dir: null,
      encoding: "UTF-8",
      line_count: 1,
      word_count: 1,
    };

    const emlDoc: EmailDocument = {
      kind: "email",
      source_format: "msg",
      subject: "Test",
      from: [],
      to: [],
      cc: [],
      bcc: [],
      reply_to: [],
      date: null,
      message_id: null,
      headers: [],
      body_html: null,
      body_text: "Hello",
      inline_assets: [],
      attachments: [],
    };

    const mboxDoc: MailboxDocument = {
      kind: "mailbox",
      archive_id: "arch-1",
      total_messages: 1,
      total_bytes: 120,
      messages: [],
    };

    const makeStructured = (format: StructuredFormat): StructuredDataDocument => ({
      kind: "structured_data",
      format,
      raw: "",
      encoding: "UTF-8",
      line_count: 1,
      parse_error: null,
      table: null,
      pretty_raw: null,
    });

    const txtDoc: PlainTextDocument = {
      kind: "plain_text",
      file_id: null,
      is_log: false,
      encoding: "UTF-8",
      total_lines: 1,
      is_chunked: false,
      chunk_size: 1,
      lines: ["hello"],
      log_counts: { error: 0, warn: 0, info: 0, debug: 0 },
    };

    const logDoc: PlainTextDocument = {
      ...txtDoc,
      is_log: true,
    };

    expect(getViewerForDocument(mdDoc).badgeText(mdDoc)).toBe("MD");
    expect(getViewerForDocument(emlDoc).badgeText(emlDoc)).toBe("MSG");
    expect(getViewerForDocument(mboxDoc).badgeText(mboxDoc)).toBe("MBOX");

    for (const fmt of ["json", "yaml", "xml", "csv", "tsv"] as const) {
      const sDoc = makeStructured(fmt);
      const reg = getViewerForDocument(sDoc);
      expect(reg.kind).toBe("structured_data");
      expect(reg.badgeText(sDoc)).toBe(fmt.toUpperCase());
    }

    expect(getViewerForDocument(txtDoc).badgeText(txtDoc)).toBe("TXT");
    expect(getViewerForDocument(logDoc).badgeText(logDoc)).toBe("LOG");
    expect(VIEWER_REGISTRY.image_preview.kind).toBe("image_preview");
  });
});
