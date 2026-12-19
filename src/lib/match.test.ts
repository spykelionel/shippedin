import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type AffectedBlock, manualBlocks, matchBlocks, versionKey } from "./match";

const fixtures = join(process.cwd(), "scanner", "fixtures");

type Case = { cve?: string; blocks?: AffectedBlock[]; version: string; expected: string; note?: string };
const { cases } = JSON.parse(readFileSync(join(fixtures, "match_cases.json"), "utf8")) as { cases: Case[] };

function blocksFor(c: Case): AffectedBlock[] {
  if (c.blocks) return c.blocks;
  const record = JSON.parse(readFileSync(join(fixtures, `${c.cve}.json`), "utf8"));
  return record.containers.cna.affected ?? [];
}

// The Python matcher says out_of_range; the database and the interface say outside_range.
const expected = (python: string) => (python === "out_of_range" ? "outside_range" : python);

describe("matchBlocks gives the same answers as scanner.match_blocks", () => {
  it.each(cases.map((c) => [`${c.cve ?? "inline"} ${c.version} ${c.note ?? ""}`.trim(), c] as const))(
    "%s",
    (_, c) => {
      expect(matchBlocks(c.version, blocksFor(c))).toBe(expected(c.expected));
    },
  );
});

describe("versionKey", () => {
  it("orders OpenSSH and OpenSSL suffixes", () => {
    const byKey = (a: string, b: string) => {
      const [x, y] = [versionKey(a), versionKey(b)];
      const i = x.findIndex((n, j) => n !== y[j]);
      return i < 0 ? 0 : x[i] - y[i];
    };
    for (const ordered of [["9.6", "9.6p1", "9.6p2", "9.7"], ["1.1.1", "1.1.1v", "1.1.1w", "1.1.2"]]) {
      expect([...ordered].reverse().sort(byKey)).toEqual(ordered);
    }
    expect(versionKey("2.6.19-rc1")).toEqual(versionKey("2.6.19"));
  });
});

describe("manualBlocks", () => {
  const m = (range_start: string | null, range_end: string | null, fixed_in: string | null, v: string) =>
    matchBlocks(v, manualBlocks({ range_start, range_end, fixed_in }));

  it("treats start and end as inclusive and fixed_in as the first fixed version", () => {
    expect(m("1.2.0", "1.2.9", null, "1.2.0")).toBe("in_range");
    expect(m("1.2.0", "1.2.9", null, "1.2.9")).toBe("in_range");
    expect(m("1.2.0", "1.2.9", null, "1.2.10")).toBe("outside_range");
    expect(m("1.2.0", null, "1.3.0", "1.2.99")).toBe("in_range");
    expect(m("1.2.0", null, "1.3.0", "1.3.0")).toBe("outside_range");
    expect(m("1.2.0", null, null, "1.1.9")).toBe("outside_range");
    expect(m("1.2.0", null, null, "7.0")).toBe("in_range");
    expect(m(null, null, "2.0", "0.5")).toBe("in_range");
  });

  it("cannot tell with no bounds or an unreadable bound", () => {
    expect(m(null, null, null, "1.0")).toBe("cannot_tell");
    expect(m("  ", "", null, "1.0")).toBe("cannot_tell");
    expect(m("1.0", "latest", null, "1.0")).toBe("cannot_tell");
  });
});

describe("hostile versions", () => {
  it("never throws on odd text", () => {
    for (const v of ["", "\n", "1.2\n3", "abc", "...", "-", "9".repeat(400)]) {
      expect(() => matchBlocks(v, [{ defaultStatus: "unaffected", versions: [{ version: v, lessThan: "2.0", status: "affected" }] }])).not.toThrow();
    }
  });
});
