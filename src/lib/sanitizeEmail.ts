import DOMPurify from "dompurify";
import type { InlineAsset } from "../types/document";

export interface SanitizeEmailOptions {
  html: string;
  inlineAssets: InlineAsset[];
  allowRemoteImages: boolean;
  adaptiveDark: boolean;
}

export interface SanitizedEmailResult {
  srcDoc: string;
  bodyHtml: string;
  blockedRemoteCount: number;
}

const REMOTE_URL_RE = /^https?:\/\//i;
const CSS_URL_RE = /url\(\s*(['"]?)(https?:\/\/[^'")\s]+)\1\s*\)/gi;

export function sanitizeEmailHtml(options: SanitizeEmailOptions): SanitizedEmailResult {
  const { html, inlineAssets, allowRemoteImages, adaptiveDark } = options;

  const cidMap = new Map<string, string>();
  for (const asset of inlineAssets) {
    cidMap.set(asset.cid.toLowerCase(), asset.data_uri);
  }

  const clean = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ["script", "iframe", "object", "embed", "form", "base", "meta", "link"],
    FORBID_ATTR: [
      "onerror",
      "onload",
      "onclick",
      "onmouseover",
      "onfocus",
      "onblur",
      "onsubmit",
      "onchange",
    ],
    ALLOW_UNKNOWN_PROTOCOLS: true, // needed so cid: survives sanitization for replacement
  });

  const parser = new DOMParser();
  const doc = parser.parseFromString(clean, "text/html");

  let blockedRemoteCount = 0;

  // Resolve cid: and filter remote images/resources
  const elementsWithSrc = doc.querySelectorAll("[src]");
  for (const el of elementsWithSrc) {
    const rawSrc = el.getAttribute("src")?.trim() ?? "";
    if (!rawSrc) continue;

    if (rawSrc.toLowerCase().startsWith("cid:")) {
      const cid = rawSrc.slice(4).trim().replace(/^<|>$/g, "").toLowerCase();
      const dataUri = cidMap.get(cid);
      if (dataUri) {
        el.setAttribute("src", dataUri);
      } else {
        el.removeAttribute("src");
      }
      continue;
    }

    if (REMOTE_URL_RE.test(rawSrc) || rawSrc.startsWith("//")) {
      if (!allowRemoteImages) {
        blockedRemoteCount += 1;
        el.setAttribute("data-blocked-src", rawSrc);
        el.removeAttribute("src");
        if (el.tagName.toLowerCase() === "img") {
          el.setAttribute("alt", el.getAttribute("alt") || "Blocked remote image");
          el.classList.add("folio-blocked-img");
        }
      }
      continue;
    }

    if (rawSrc.toLowerCase().startsWith("javascript:")) {
      el.removeAttribute("src");
    }
  }

  // Strip or count remote srcset / background attributes
  for (const el of doc.querySelectorAll("[srcset]")) {
    const val = el.getAttribute("srcset") ?? "";
    if (val.includes("http://") || val.includes("https://") || val.includes("//")) {
      if (!allowRemoteImages) {
        blockedRemoteCount += 1;
        el.removeAttribute("srcset");
      }
    }
  }

  for (const el of doc.querySelectorAll("[background]")) {
    const val = el.getAttribute("background")?.trim() ?? "";
    if (REMOTE_URL_RE.test(val) && !allowRemoteImages) {
      blockedRemoteCount += 1;
      el.removeAttribute("background");
    }
  }

  // Strip remote CSS url(...) in inline styles when blocked
  if (!allowRemoteImages) {
    for (const el of doc.querySelectorAll("[style]")) {
      const style = el.getAttribute("style") ?? "";
      if (CSS_URL_RE.test(style)) {
        CSS_URL_RE.lastIndex = 0;
        const replaced = style.replace(CSS_URL_RE, () => {
          blockedRemoteCount += 1;
          return "none";
        });
        el.setAttribute("style", replaced);
      }
    }
  }

  // Ensure links open externally via target=_blank + safe rel, strip javascript: hrefs
  for (const link of doc.querySelectorAll("a[href]")) {
    const href = link.getAttribute("href")?.trim() ?? "";
    if (href.toLowerCase().startsWith("javascript:")) {
      link.removeAttribute("href");
      continue;
    }
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener noreferrer");
    if (!link.getAttribute("title") && href) {
      link.setAttribute("title", href);
    }
  }

  const bodyHtml = doc.body.innerHTML;
  const themeCss = adaptiveDark
    ? `
      html, body {
        background: #18181b !important;
        color: #e4e4e7 !important;
      }
      a { color: #818cf8 !important; }
      blockquote { border-left: 3px solid #3f3f46; padding-left: 12px; color: #a1a1aa; }
      table, td, th { border-color: #3f3f46 !important; }
    `
    : `
      html, body {
        background: #ffffff;
        color: #18181b;
      }
      a { color: #4338ca; }
      blockquote { border-left: 3px solid #e4e4e7; padding-left: 12px; color: #52525b; }
    `;

  const srcDoc = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 20px 24px 36px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    font-size: 14.5px;
    line-height: 1.6;
    overflow-wrap: anywhere;
  }
  img { max-width: 100%; height: auto; }
  img.folio-blocked-img {
    display: inline-block;
    min-width: 120px;
    padding: 6px 10px;
    border: 1px dashed #a1a1aa;
    border-radius: 6px;
    font-size: 12px;
    color: #71717a;
    background: rgba(161, 161, 170, 0.08);
  }
  pre, code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 13px; }
  pre { overflow-x: auto; padding: 12px; border-radius: 6px; background: rgba(113,113,122,0.12); }
  table { max-width: 100%; border-collapse: collapse; }
  ${themeCss}
</style>
</head>
<body>${bodyHtml}</body>
</html>`;

  return { srcDoc, bodyHtml, blockedRemoteCount };
}
