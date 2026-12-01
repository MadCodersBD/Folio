import { describe, expect, it } from "vitest";
import { getViewerForDocument, VIEWER_REGISTRY } from "./registry";
import type { EmailDocument, MarkdownDocument } from "../types/document";

describe("VIEWER_REGISTRY", () => {
  it("dispatches markdown and email documents to their viewers", () => {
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

    const mdReg = getViewerForDocument(mdDoc);
    expect(mdReg.kind).toBe("markdown");
    expect(mdReg.badgeText(mdDoc)).toBe("MD");

    const msgReg = getViewerForDocument(emlDoc);
    expect(msgReg.kind).toBe("email");
    expect(msgReg.badgeText(emlDoc)).toBe("MSG");
    expect(VIEWER_REGISTRY.image_preview.kind).toBe("image_preview");
  });
});
