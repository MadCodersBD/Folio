import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkFrontmatter from "remark-frontmatter";
import remarkRehype from "remark-rehype";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeHighlight from "rehype-highlight";
import rehypeStringify from "rehype-stringify";

export function githubSlug(input: string): string {
  let out = "";
  let prevHyphen = false;
  for (const ch of input.trim().toLowerCase()) {
    if (/[\p{L}\p{N}]/u.test(ch)) {
      out += ch;
      prevHyphen = false;
    } else if (ch === " " || ch === "-" || ch === "_") {
      if (!prevHyphen && out.length > 0) {
        out += "-";
        prevHyphen = true;
      }
    }
  }
  out = out.replace(/-+$/, "");
  return out || "section";
}

function rehypeHeadingIds() {
  return (tree: any) => {
    const counts = new Map<string, number>();
    const visit = (node: any) => {
      if (!node || typeof node !== "object") return;
      if (node.type === "element" && /^h[1-6]$/.test(node.tagName)) {
        const text = extractText(node);
        const base = githubSlug(text);
        const seen = counts.get(base) ?? 0;
        const slug = seen === 0 ? base : `${base}-${seen}`;
        counts.set(base, seen + 1);
        node.properties = node.properties || {};
        node.properties.id = slug;
      }
      if (Array.isArray(node.children)) {
        for (const child of node.children) visit(child);
      }
    };
    visit(tree);
  };
}

function extractText(node: any): string {
  if (!node) return "";
  if (node.type === "text") return String(node.value ?? "");
  if (Array.isArray(node.children)) {
    return node.children.map(extractText).join("");
  }
  return "";
}

const sanitizeSchema = {
  ...defaultSchema,
  clobberPrefix: "",
  attributes: {
    ...defaultSchema.attributes,
    "*": [...(defaultSchema.attributes?.["*"] || []), "className", "id"],
    code: [...(defaultSchema.attributes?.code || []), "className"],
    span: [...(defaultSchema.attributes?.span || []), "className"],
    input: ["type", "checked", "disabled"],
  },
};

export async function renderMarkdownToHtml(markdownBody: string): Promise<string> {
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkFrontmatter, ["yaml", "toml"])
    .use(remarkRehype)
    .use(rehypeHeadingIds)
    .use(rehypeSanitize, sanitizeSchema)
    .use(rehypeHighlight, { detect: true, ignoreMissing: true })
    .use(rehypeStringify)
    .process(markdownBody);

  return String(file);
}
