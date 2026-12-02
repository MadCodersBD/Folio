import { describe, expect, it } from "vitest";
import {
  buildLineMatcher,
  detectLogLevel,
  splitHighlightSegments,
} from "./logParser";

describe("logParser helpers", () => {
  it("detects standard log levels without false positives", () => {
    expect(detectLogLevel("2026-12-02 10:00:00 [ERROR] connection lost")).toBe("error");
    expect(detectLogLevel("WARN: retrying request")).toBe("warn");
    expect(detectLogLevel("2026 INFO Server ready")).toBe("info");
    expect(detectLogLevel("trace - entering loop")).toBe("debug");
    expect(detectLogLevel("user_errors=0 status=ok")).toBeNull();
  });

  it("matches substring and regex queries safely and splits highlight segments", () => {
    const sub = buildLineMatcher("folio", false, false);
    expect(sub.error).toBeNull();
    expect(sub.test("Hello FOLIO!")).toBe(true);
    expect(sub.findRanges("Hello FOLIO folio")).toEqual([
      [6, 11],
      [12, 17],
    ]);

    const segments = splitHighlightSegments("Hello FOLIO!", [[6, 11]]);
    expect(segments).toEqual([
      { text: "Hello ", highlight: false },
      { text: "FOLIO", highlight: true },
      { text: "!", highlight: false },
    ]);

    const re = buildLineMatcher("err(or)?\\s+\\d+", true, false);
    expect(re.error).toBeNull();
    expect(re.test("ERR 42 failed")).toBe(true);

    // Zero-length regex should not infinite-loop
    const zeroLen = buildLineMatcher("a*", true, false);
    expect(zeroLen.findRanges("bbb")).toEqual([]);

    const bad = buildLineMatcher("[broken", true, false);
    expect(bad.error).toBeTruthy();
  });
});
