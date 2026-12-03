import { describe, expect, it } from "vitest";
import {
  collectAllExpandableIds,
  collectInitialExpandedIds,
  flattenTree,
  formatRowsAsCsv,
  parseJsonToTree,
  parseXmlToTree,
  parseYamlToTree,
  sortAndFilterRows,
} from "./structuredData";

describe("structuredData helpers", () => {
  it("parses JSON into a tree, expands, and filters matching descendants", () => {
    const res = parseJsonToTree(
      JSON.stringify({
        service: "folio",
        features: { mbox: true, tags: ["fast", "offline"] },
      })
    );
    expect(res.error).toBeNull();
    expect(res.root).not.toBeNull();

    const expanded = collectInitialExpandedIds(res.root!, 2);
    const rows = flattenTree(res.root!, expanded);
    expect(rows.some((r) => r.node.key === "service" && r.node.displayValue === "folio")).toBe(true);

    const filtered = flattenTree(res.root!, new Set(), "offline");
    expect(filtered.map((r) => r.node.key)).toEqual(["root", "features", "tags", "[1]"]);
    expect(filtered[filtered.length - 1].isMatch).toBe(true);

    const allIds = collectAllExpandableIds(res.root!);
    expect(allIds.has("root")).toBe(true);
  });

  it("parses single and multi-document YAML and reports syntax errors", () => {
    const ok = parseYamlToTree("app: folio\ncount: 3\n");
    expect(ok.error).toBeNull();
    expect(ok.root?.children[0].key).toBe("app");

    const multi = parseYamlToTree("---\na: 1\n---\nb: 2\n");
    expect(multi.error).toBeNull();
    expect(multi.root?.children).toHaveLength(2);
    expect(multi.root?.children[0].key).toBe("Document 1");

    const bad = parseYamlToTree("key: [unclosed");
    expect(bad.root).toBeNull();
    expect(bad.error).toBeTruthy();
  });

  it("parses XML elements and attributes and rejects malformed XML", () => {
    const ok = parseXmlToTree('<catalog id="c1"><item sku="x">Book</item></catalog>');
    expect(ok.error).toBeNull();
    expect(ok.root?.key).toBe("<catalog>");
    expect(ok.root?.attributes).toEqual([{ name: "id", value: "c1" }]);
    expect(ok.root?.children[0].displayValue).toBe("Book");

    const bad = parseXmlToTree("<catalog><unclosed></catalog>");
    expect(bad.root).toBeNull();
    expect(bad.error).toBeTruthy();
  });

  it("sorts numeric and text CSV columns, filters, and formats CSV output", () => {
    const headers = ["name", "score"];
    const rows = [
      ["Bob", "20"],
      ["Alice", "100"],
      ["Carol", "3"],
      ["Dave", ""],
    ];

    const numericAsc = sortAndFilterRows(rows, headers, "", "all", 1, "asc");
    expect(numericAsc.rowIndices).toEqual([2, 0, 1, 3]);

    const filtered = sortAndFilterRows(rows, headers, "alice", 0, null, null);
    expect(filtered.rowIndices).toEqual([1]);

    const csv = formatRowsAsCsv(["name", "note"], [['Ada, "Q"', "ok"]]);
    expect(csv).toBe('name,note\n"Ada, ""Q""",ok');
  });
});
