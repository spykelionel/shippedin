// Version matching, a port of match_blocks in scanner/scanner.py. Plain code, no model.
// Both are tested against scanner/fixtures/match_cases.json, so they give the same answers.

export type MatchResult = "in_range" | "outside_range" | "cannot_tell";

export type VersionEntry = {
  version: string;
  status: string;
  versionType?: string;
  lessThan?: string;
  lessThanOrEqual?: string;
};

export type AffectedBlock = { defaultStatus?: string; versions?: VersionEntry[] };

type Key = [number, number, number, number];

// Three numbers, then a suffix rank, so 9.6 < 9.6p1 < 9.7 and 1.1.1 < 1.1.1w.
// Text after "-" (a package revision or "rc1") is ignored.
export function versionKey(version: string): Key {
  const numbers: number[] = [];
  let suffix = 0;
  for (const part of version.split("-")[0].split(".").slice(0, 3)) {
    const [, digits, tail] = /^(\d*)([\s\S]*)$/.exec(part)!;
    numbers.push(digits ? Number(digits) : 0);
    if (tail) {
      const mark = /^(?:p(\d+)|([a-z]))$/.exec(tail);
      if (mark) suffix = mark[1] !== undefined ? Number(mark[1]) : mark[2].charCodeAt(0) - 96;
      break;
    }
  }
  while (numbers.length < 3) numbers.push(0);
  return [numbers[0], numbers[1], numbers[2], suffix];
}

function compare(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

const readable = (bound: string) => /^\d/.test(bound);

// true, false, or null when a bound cannot be read.
function inside(version: string, entry: VersionEntry): boolean | null {
  const low = versionKey(entry.version);
  const value = versionKey(version);
  if (entry.lessThan !== undefined) {
    if (!readable(entry.lessThan)) return null;
    return compare(low, value) <= 0 && compare(value, versionKey(entry.lessThan)) < 0;
  }
  if (entry.lessThanOrEqual !== undefined) {
    const high = entry.lessThanOrEqual;
    if (high === "*") return compare(value, low) >= 0;
    if (high.endsWith(".*")) {
      const branch = high.slice(0, -2).split(".").map(Number);
      return compare(value, low) >= 0 && compare(value.slice(0, branch.length), branch) === 0;
    }
    if (!readable(high)) return null;
    return compare(low, value) <= 0 && compare(value, versionKey(high)) <= 0;
  }
  return compare(value, low) === 0;
}

// A version no entry covers takes the block's default status. A default of "unknown" (or none),
// an unreadable bound, or no readable entry at all gives cannot_tell, never outside_range.
export function matchBlocks(version: string, blocks: readonly AffectedBlock[]): MatchResult {
  let anyReadable = false;
  let affected = false;
  let unsure = false;
  for (const block of blocks) {
    const entries = (block.versions ?? []).filter((e) => e.versionType !== "git");
    if (entries.length === 0) continue;
    anyReadable = true;
    let status: string | null = null;
    for (const entry of entries) {
      const hit = inside(version, entry);
      if (hit === null) {
        unsure = true;
      } else if (hit) {
        // An explicit "affected" entry wins over any "unaffected" one, in any order.
        if (entry.status === "affected") {
          status = "affected";
          break;
        }
        status = status ?? entry.status;
      }
    }
    status = status ?? block.defaultStatus ?? "unknown";
    if (status === "affected") affected = true;
    else if (status !== "unaffected") unsure = true;
  }
  if (affected) return "in_range";
  return unsure || !anyReadable ? "cannot_tell" : "outside_range";
}

export type ManualRange = {
  range_start: string | null;
  range_end: string | null;
  fixed_in: string | null;
};

// A manual advisory: range_start and range_end are inclusive, fixed_in is the first fixed
// version. With no bound at all, or a bound that does not start with a digit, the answer is
// cannot_tell.
export function manualBlocks({ range_start, range_end, fixed_in }: ManualRange): AffectedBlock[] {
  const bounds = [range_start, range_end, fixed_in].map((b) => b?.trim() || null);
  const [start, end, fixed] = bounds;
  if (bounds.every((b) => b === null)) return [];
  if (bounds.some((b) => b !== null && !readable(b))) {
    return [{ defaultStatus: "unknown", versions: [{ version: "0", lessThan: "unreadable", status: "affected" }] }];
  }
  const entry: VersionEntry = { version: start ?? "0", status: "affected" };
  if (fixed) entry.lessThan = fixed;
  else entry.lessThanOrEqual = end ?? "*";
  return [{ defaultStatus: "unaffected", versions: [entry] }];
}

export function readableBound(bound: string): boolean {
  return bound.trim() === "" || readable(bound.trim());
}
