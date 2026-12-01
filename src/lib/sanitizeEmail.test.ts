import { describe, expect, it } from "vitest";
import { sanitizeEmailHtml } from "./sanitizeEmail";

describe("sanitizeEmailHtml", () => {
  it("strips dangerous script tags, iframes, and inline event handlers", () => {
    const dirty =
      '<div><script>alert(1)</script><iframe src="https://evil.test"></iframe><p onclick="steal()">Hello</p><img src="x" onerror="alert(2)"></div>';

    const res = sanitizeEmailHtml({
      html: dirty,
      inlineAssets: [],
      allowRemoteImages: false,
      adaptiveDark: false,
    });

    expect(res.bodyHtml).not.toContain("<script");
    expect(res.bodyHtml).not.toContain("<iframe");
    expect(res.bodyHtml).not.toContain("onclick");
    expect(res.bodyHtml).not.toContain("onerror");
    expect(res.bodyHtml).toContain("Hello");
  });

  it("resolves cid: inline images to data URIs", () => {
    const html = '<p>Logo: <img src="cid:logo@folio" alt="Logo"></p>';
    const res = sanitizeEmailHtml({
      html,
      inlineAssets: [
        {
          cid: "logo@folio",
          mime_type: "image/png",
          data_uri: "data:image/png;base64,AAAA",
        },
      ],
      allowRemoteImages: false,
      adaptiveDark: false,
    });

    expect(res.blockedRemoteCount).toBe(0);
    expect(res.bodyHtml).toContain("data:image/png;base64,AAAA");
  });

  it("blocks remote images by default and allows them when toggled on", () => {
    const html = '<img src="https://tracker.example.com/pixel.png" alt="Pixel">';

    const blocked = sanitizeEmailHtml({
      html,
      inlineAssets: [],
      allowRemoteImages: false,
      adaptiveDark: false,
    });
    expect(blocked.blockedRemoteCount).toBe(1);
    expect(blocked.bodyHtml).not.toMatch(/\ssrc="https:\/\/tracker\.example\.com\/pixel\.png"/);
    expect(blocked.bodyHtml).toContain("folio-blocked-img");

    const allowed = sanitizeEmailHtml({
      html,
      inlineAssets: [],
      allowRemoteImages: true,
      adaptiveDark: false,
    });
    expect(allowed.blockedRemoteCount).toBe(0);
    expect(allowed.bodyHtml).toContain('src="https://tracker.example.com/pixel.png"');
  });

  it("adds target=_blank and strips javascript: hrefs on links", () => {
    const html =
      '<a href="https://example.com">Safe</a><a href="javascript:alert(1)">Bad</a>';

    const res = sanitizeEmailHtml({
      html,
      inlineAssets: [],
      allowRemoteImages: false,
      adaptiveDark: false,
    });

    expect(res.bodyHtml).toContain('target="_blank"');
    expect(res.bodyHtml).toContain('rel="noopener noreferrer"');
    expect(res.bodyHtml).not.toContain("javascript:");
  });
});
