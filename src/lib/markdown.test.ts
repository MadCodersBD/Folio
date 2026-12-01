import { describe, expect, it } from "vitest";
import { githubSlug, renderMarkdownToHtml } from "./markdown";

describe("markdown rendering", () => {
  it("renders GFM tables and heading IDs aligned with TOC slugs", async () => {
    const md = `# Overview\n\n## Details\n\n## Details\n\n| Key | Val |\n| --- | --- |\n| A | 1 |\n`;
    const html = await renderMarkdownToHtml(md);

    expect(html).toContain('<h1 id="overview">Overview</h1>');
    expect(html).toContain('<h2 id="details">Details</h2>');
    expect(html).toContain('<h2 id="details-1">Details</h2>');
    expect(html).toContain("<table>");
  });

  it("sanitizes raw script tags inside markdown", async () => {
    const md = `Hello <script>alert(1)</script> **world**`;
    const html = await renderMarkdownToHtml(md);

    expect(html).not.toContain("<script");
    expect(html).toContain("<strong>world</strong>");
  });

  it("generates expected github-style slugs", () => {
    expect(githubSlug("Hello, Folio World!")).toBe("hello-folio-world");
  });
});
