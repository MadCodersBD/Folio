export type LogLevel = "error" | "warn" | "info" | "debug";

export interface LineMatcher {
  test: (line: string) => boolean;
  findRanges: (line: string) => Array<[number, number]>;
  error: string | null;
}

export function detectLogLevel(line: string): LogLevel | null {
  const prefix = line.slice(0, 200);
  const tokens = prefix.split(/[^A-Za-z0-9]+/);
  for (const token of tokens) {
    if (!token) continue;
    const upper = token.toUpperCase();
    if (
      upper === "ERROR" ||
      upper === "ERR" ||
      upper === "FATAL" ||
      upper === "CRITICAL" ||
      upper === "CRIT" ||
      upper === "SEVERE"
    ) {
      return "error";
    }
    if (upper === "WARN" || upper === "WARNING") {
      return "warn";
    }
    if (upper === "INFO" || upper === "NOTICE") {
      return "info";
    }
    if (upper === "DEBUG" || upper === "TRACE" || upper === "VERBOSE") {
      return "debug";
    }
  }
  return null;
}

export function buildLineMatcher(
  query: string,
  isRegex: boolean,
  caseSensitive: boolean
): LineMatcher {
  if (!query) {
    return {
      test: () => true,
      findRanges: () => [],
      error: null,
    };
  }

  if (isRegex) {
    try {
      const flags = caseSensitive ? "g" : "gi";
      const regex = new RegExp(query, flags);
      return {
        test: (line: string) => {
          regex.lastIndex = 0;
          return regex.test(line);
        },
        findRanges: (line: string) => {
          const ranges: Array<[number, number]> = [];
          regex.lastIndex = 0;
          let match: RegExpExecArray | null;
          while ((match = regex.exec(line)) !== null) {
            const len = match[0].length;
            if (len === 0) {
              regex.lastIndex += 1;
              continue;
            }
            ranges.push([match.index, match.index + len]);
            if (ranges.length >= 200) break;
          }
          return ranges;
        },
        error: null,
      };
    } catch (err) {
      return {
        test: () => true,
        findRanges: () => [],
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  const needle = caseSensitive ? query : query.toLowerCase();
  return {
    test: (line: string) => {
      const hay = caseSensitive ? line : line.toLowerCase();
      return hay.includes(needle);
    },
    findRanges: (line: string) => {
      const hay = caseSensitive ? line : line.toLowerCase();
      const ranges: Array<[number, number]> = [];
      let idx = 0;
      while ((idx = hay.indexOf(needle, idx)) !== -1) {
        ranges.push([idx, idx + needle.length]);
        idx += needle.length;
        if (ranges.length >= 200) break;
      }
      return ranges;
    },
    error: null,
  };
}

export function splitHighlightSegments(
  line: string,
  ranges: Array<[number, number]>
): Array<{ text: string; highlight: boolean }> {
  if (ranges.length === 0) {
    return [{ text: line, highlight: false }];
  }

  const segments: Array<{ text: string; highlight: boolean }> = [];
  let cursor = 0;
  for (const [start, end] of ranges) {
    const safeStart = Math.max(cursor, start);
    if (safeStart >= end) continue;
    if (safeStart > cursor) {
      segments.push({ text: line.slice(cursor, safeStart), highlight: false });
    }
    segments.push({ text: line.slice(safeStart, end), highlight: true });
    cursor = end;
  }
  if (cursor < line.length) {
    segments.push({ text: line.slice(cursor), highlight: false });
  }
  return segments;
}
