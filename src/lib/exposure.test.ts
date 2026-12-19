import { describe, expect, it } from "vitest";
import { isStale, parseAdvisoryFile } from "./advisories";
import { type AnyAdvisory, type ExposureComponent, type ExposureRelease, exposeAdvisory, exposeAll } from "./exposure";

const kernel: AnyAdvisory = {
  key: "cve:CVE-2024-1086",
  cve_id: "CVE-2024-1086",
  manual_id: null,
  title: "nf_tables use after free",
  component: "linux kernel",
  blocks: [{ defaultStatus: "unaffected", versions: [{ version: "3.15", lessThan: "6.8", status: "affected" }] }],
};

const release = (id: number, units: number | null, tracked: string[] | null): ExposureRelease => ({
  id,
  product_id: 1,
  product_name: "Router",
  version: `v${id}`,
  units_sold: units,
  tracked_components: tracked,
});
const comp = (release_id: number, name: string, version: string): ExposureComponent => ({
  release_id,
  name,
  version,
  file_path: "/lib/modules",
  evidence: version,
});

const TRACKED = ["linux kernel", "busybox"];

describe("exposeAdvisory", () => {
  const releases = [release(1, 1000, TRACKED), release(2, 500, TRACKED), release(3, null, TRACKED), release(4, 50, TRACKED), release(5, 9, null), release(6, 7, ["busybox"])];
  const components = [comp(1, "linux kernel", "4.14.113"), comp(2, "linux kernel", "6.9.1"), comp(3, "Linux Kernel", "5.4.80")];
  const e = exposeAdvisory(kernel, releases, components);

  it("gives each version one of the four results", () => {
    expect(e.releases.map((r) => r.result)).toEqual(["in_range", "outside_range", "in_range", "not_seen", "cannot_tell", "cannot_tell"]);
    expect(e.releases[4].why).toMatch(/not been scanned/);
    expect(e.releases[5].why).toMatch(/did not look for linux kernel/);
    expect(e.releases[0].why).toMatch(/without changing the number/);
  });

  it("keeps the evidence and sums the units in range", () => {
    expect(e.releases[0].found?.version).toBe("4.14.113");
    expect(e.unitsInRange).toBe(1000);
    expect(e.inRangeWithoutUnits).toBe(1);
    expect(e.counts).toEqual({ in_range: 2, outside_range: 1, not_seen: 1, cannot_tell: 2 });
  });

  it("cannot tell when the range is unreadable", () => {
    const r = exposeAdvisory({ ...kernel, blocks: [] }, [release(1, 10, TRACKED)], [comp(1, "linux kernel", "5.4.80")]);
    expect(r.releases[0].result).toBe("cannot_tell");
  });
});

describe("exposeAll", () => {
  it("puts advisories that reach a version first", () => {
    const quiet: AnyAdvisory = { ...kernel, key: "manual:1", cve_id: null, manual_id: 1, component: "busybox" };
    const order = exposeAll([quiet, kernel], [release(1, 10, TRACKED)], [comp(1, "linux kernel", "5.4.80"), comp(1, "busybox", "1.30.1")]);
    expect(order.map((e) => e.advisory.key)).toEqual(["cve:CVE-2024-1086", "manual:1"]);
  });
});

describe("parseAdvisoryFile", () => {
  const file = {
    schema: 1,
    generated_at: "2026-12-19T12:00:00Z",
    sources: { kev: { catalog_version: "2026.12.18" } },
    components: ["linux kernel"],
    advisories: [
      { cve_id: "CVE-2024-1086", component: "linux kernel", name: "<script>x</script>", date_added: "2024-05-30", affected: [{ defaultStatus: "unaffected", versions: [{ version: "3.15", lessThan: "6.8", status: "affected" }, { nope: 1 }] }], cve_url: "javascript:alert(1)" },
      { cve_id: "not a cve", component: "linux kernel" },
      null,
    ],
  };

  it("keeps good entries, drops malformed ones and rebuilds links", () => {
    const parsed = parseAdvisoryFile(file);
    expect(parsed.advisories).toHaveLength(1);
    expect(parsed.advisories[0].cve_url).toBe("https://www.cve.org/CVERecord?id=CVE-2024-1086");
    expect(parsed.advisories[0].affected[0].versions).toHaveLength(1);
    expect(parsed.advisories[0].name).toBe("<script>x</script>"); // React escapes it when shown
    expect(parsed.catalog_version).toBe("2026.12.18");
  });

  it("refuses a file in another format", () => {
    expect(() => parseAdvisoryFile({ schema: 2, advisories: [] })).toThrow(/format/);
    expect(() => parseAdvisoryFile("x")).toThrow();
  });

  it("calls a file older than two days stale", () => {
    const parsed = parseAdvisoryFile(file);
    expect(isStale(parsed, Date.parse("2026-12-20T12:00:00Z"))).toBe(false);
    expect(isStale(parsed, Date.parse("2026-12-21T12:00:01Z"))).toBe(true);
  });
});
