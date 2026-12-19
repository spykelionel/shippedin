import { describe, expect, it } from "vitest";
import { compareReleases, type CompareComponent, type CompareRelease } from "./compare";

const release = (id: number, version: string, released_on: string | null, tracked: string[] | null): CompareRelease => ({
  id,
  version,
  released_on,
  tracked_components: tracked,
});
const component = (release_id: number, name: string, version: string): CompareComponent => ({
  release_id,
  name,
  version,
  file_path: `/bin/${name}`,
  evidence: `${name} ${version}`,
});

describe("compareReleases", () => {
  const tracked = ["busybox", "dropbear", "openssl", "zlib"];
  const releases = [
    release(3, "3.0", "2025-01-10", tracked),
    release(1, "1.0", "2020-03-01", tracked),
    release(2, "2.0", "2022-06-15", ["busybox", "dropbear", "openssl"]), // an older scanner without zlib
    release(4, "4.0-beta", null, null), // never scanned
  ];
  const components = [
    component(1, "busybox", "1.30.1"),
    component(2, "busybox", "1.33.2"),
    component(3, "busybox", "1.36.1"),
    component(1, "dropbear", "2019.78"),
    component(2, "dropbear", "2019.78"),
    component(3, "dropbear", "2019.78"),
    component(3, "openssl", "3.0.15"),
  ];
  const result = compareReleases(releases, components);

  it("puts scanned versions oldest first and leaves out unscanned ones", () => {
    expect(result.columns.map((c) => c.version)).toEqual(["1.0", "2.0", "3.0"]);
  });

  it("marks a component whose version changed", () => {
    const busybox = result.rows.find((r) => r.component === "busybox")!;
    expect(busybox.differs).toBe(true);
    expect(busybox.cells.map((c) => (c.kind === "found" ? c.version : c.kind))).toEqual(["1.30.1", "1.33.2", "1.36.1"]);
  });

  it("does not mark a component that stayed the same", () => {
    expect(result.rows.find((r) => r.component === "dropbear")!.differs).toBe(false);
  });

  it("shows Not seen where a scan looked and found nothing, and that counts as a difference", () => {
    const openssl = result.rows.find((r) => r.component === "openssl")!;
    expect(openssl.cells.map((c) => c.kind)).toEqual(["not_seen", "not_seen", "found"]);
    expect(openssl.differs).toBe(true);
  });

  it("separates not tracked by that scan from not seen", () => {
    const only = compareReleases([release(1, "1.0", null, ["zlib"]), release(2, "2.0", null, ["busybox"])], [component(1, "zlib", "1.2.13")]);
    expect(only.rows[0].cells.map((c) => c.kind)).toEqual(["found", "not_tracked"]);
    expect(only.rows[0].differs).toBe(false);
  });

  it("lists components tracked but found in no version", () => {
    expect(result.neverSeen).toEqual(["zlib"]);
  });

  it("orders by id when release dates are missing or equal", () => {
    const r = compareReleases([release(9, "b", null, []), release(5, "a", null, [])], []);
    expect(r.columns.map((c) => c.version)).toEqual(["a", "b"]);
  });
});
