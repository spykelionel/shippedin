// Two-user access test for every table (Milestone 1 "done when").
// Runs against the local Gen 3 stack only. It signs up two new users on every run, so it refuses any
// backend that is not on localhost. Start the stack with `aws amplifygen3 local run`, then:
//   $env:SHIPPEDIN_ACCESS_TEST = "1"; $env:AMPLIFY_BACKEND_URL = "http://localhost:3001"
//   $env:AMPLIFY_BACKEND_PUBLISHABLE_KEY = "hpk_v1.local"; npx vitest run src/lib/db/access.test.ts
import { createClientFromEnv } from "@aws-amplifygen3/backend-client-js";
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ScanReport } from "@/lib/scan/types";
import { createProduct, createRelease, DbError, deleteProduct, listComponents, listProducts, listReleases, saveScan, type Db } from "./queries";

const url = process.env.AMPLIFY_BACKEND_URL ?? "";
const enabled = process.env.SHIPPEDIN_ACCESS_TEST === "1";
const isLocal = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url);

const TABLES = ["products", "releases", "components", "manual_advisories", "decisions", "incidents"] as const;

const report: ScanReport = {
  status: "ok",
  scanner_version: "0.2.0",
  tracked: 3,
  found: 2,
  components: [
    { name: "busybox", result: "found", version: "1.36.1", path: "/bin/busybox", evidence: "BusyBox v1.36.1" },
    { name: "dropbear", result: "found", version: "2022.82", path: "/usr/sbin/dropbear", evidence: "Dropbear sshd v2022.82" },
  ],
  not_seen: [{ name: "openssl", result: "not_seen" }],
};
const image = { name: "test-image.bin", size: 1024, sha256: "a".repeat(64) };

type User = { db: Db; id: string; email: string };

async function signUp(tag: string, password: string): Promise<User> {
  const db = createClientFromEnv(); // in Node each client keeps its own session
  const email = `access-${tag}-${Date.now()}-${randomBytes(3).toString("hex")}@example.com`;
  const up = await db.auth.signUp.email({ email, password, name: tag });
  if (up.error) throw new Error(`sign-up ${tag}: ${up.error.code} ${up.error.message}`);
  const signIn = await db.auth.signIn.email({ email, password });
  if (signIn.error) throw new Error(`sign-in ${tag}: ${signIn.error.code} ${signIn.error.message}`);
  const { data } = await db.auth.getSession();
  const id = data?.session?.user?.id;
  if (!id) throw new Error(`no session for ${tag}`);
  return { db, id, email };
}

async function count(db: Db, table: string): Promise<number> {
  const { data, error } = await db.from(table).select("id");
  if (error) throw new Error(`${table}: ${error.code} ${error.message}`);
  return (data ?? []).length;
}

describe.skipIf(!enabled)("two-user access on every table", () => {
  let a: User;
  let b: User;
  let anon: Db;
  const ids = {} as Record<(typeof TABLES)[number], number>;

  beforeAll(async () => {
    if (!isLocal) throw new Error(`Refusing to run: ${url || "(no AMPLIFY_BACKEND_URL)"} is not a local backend`);
    const password = randomBytes(18).toString("base64");
    a = await signUp("a", password);
    b = await signUp("b", password);
    anon = createClientFromEnv();
    console.log("test users (local stack):", a.email, b.email);

    // User A owns one row in every table.
    const product = await createProduct(a.db, { name: "Router X", category: "router" });
    const release = await createRelease(a.db, product.id, { version: "1.0.0", released_on: "2024-05-01", units_sold: 1200 });
    await saveScan(a.db, release.id, report, image);
    const components = await listComponents(a.db, release.id);
    const advisory = await a.db.from("manual_advisories").insert({ title: "Supplier notice", component: "busybox", range_end: "1.36.1" }).select("id").single();
    const decision = await a.db.from("decisions").insert({ release_id: release.id, cve_id: "CVE-2024-0001", result: "in_range", decision: "investigate", reason: "Version in range" }).select("id").single();
    const incident = await a.db.from("incidents").insert({ manual_advisory_id: advisory.data?.id }).select("id").single();
    for (const r of [advisory, decision, incident]) if (r.error) throw new Error(`${r.error.code} ${r.error.message}`);
    Object.assign(ids, {
      products: product.id,
      releases: release.id,
      components: components[0].id,
      manual_advisories: advisory.data!.id,
      decisions: decision.data!.id,
      incidents: incident.data!.id,
    });
  });

  afterAll(async () => {
    if (!a) return;
    await a.db.from("incidents").delete().eq("owner_id", a.id);
    await a.db.from("manual_advisories").delete().eq("owner_id", a.id);
    await a.db.from("products").delete().eq("owner_id", a.id);
    await b?.db.from("products").delete().eq("owner_id", b.id);
  });

  it("user A sees exactly their own row in every table", async () => {
    for (const t of TABLES) expect(await count(a.db, t), t).toBe(t === "components" ? 2 : 1);
  });

  it("user B sees none of user A's rows", async () => {
    for (const t of TABLES) expect(await count(b.db, t), t).toBe(0);
    expect(await listProducts(b.db)).toEqual([]);
  });

  it("a signed-out visitor reaches no table", async () => {
    for (const t of TABLES) {
      const { error } = await anon.from(t).select("id");
      expect(error?.code, t).toBe("42501");
    }
  });

  it("user B can change and delete none of user A's rows", async () => {
    const changes: Record<(typeof TABLES)[number], Record<string, unknown>> = {
      products: { name: "taken" },
      releases: { units_sold: 0 },
      components: { version: "9.9.9" },
      manual_advisories: { title: "taken" },
      decisions: { reason: "taken" },
      incidents: { notes: "taken" },
    };
    for (const t of TABLES) {
      const updated = await b.db.from(t).update(changes[t]).eq("id", ids[t]).select("id");
      expect(updated.data ?? [], `update ${t}`).toEqual([]);
      const deleted = await b.db.from(t).delete().eq("id", ids[t]).select("id");
      expect(deleted.data ?? [], `delete ${t}`).toEqual([]);
    }
    for (const t of TABLES) expect(await count(a.db, t), `${t} intact`).toBe(t === "components" ? 2 : 1);
    const [release] = await listReleases(a.db, ids.products);
    expect(release.units_sold).toBe(1200);
  });

  it("user B cannot attach rows to user A's parents", async () => {
    const own = await createProduct(b.db, { name: "B product", category: null });
    const ownRelease = await createRelease(b.db, own.id, { version: "2.0", released_on: null, units_sold: null });
    const attempts = {
      "release on A's product": b.db.from("releases").insert({ product_id: ids.products, version: "evil" }),
      "component on A's release": b.db.from("components").insert({ release_id: ids.releases, name: "x", version: "1", file_path: "/x", evidence: "x" }),
      "decision on A's release": b.db.from("decisions").insert({ release_id: ids.releases, cve_id: "CVE-2024-0002", result: "not_seen", decision: "x", reason: "x" }),
      "decision on A's advisory": b.db.from("decisions").insert({ release_id: ownRelease.id, manual_advisory_id: ids.manual_advisories, result: "not_seen", decision: "x", reason: "x" }),
      "incident on A's advisory": b.db.from("incidents").insert({ manual_advisory_id: ids.manual_advisories }),
      "product owned by A": b.db.from("products").insert({ name: "forged", owner_id: a.id }),
    };
    for (const [label, attempt] of Object.entries(attempts)) {
      const { error } = await attempt;
      expect(error, label).not.toBeNull();
    }
    await expect(saveScan(b.db, ids.releases, report, image)).rejects.toBeInstanceOf(DbError);
    expect(await listComponents(a.db, ids.releases)).toHaveLength(2);
  });

  it("user A cannot give a row to user B", async () => {
    const { data } = await a.db.from("products").update({ owner_id: b.id }).eq("id", ids.products).select("id");
    expect(data ?? []).toEqual([]);
    expect(await count(a.db, "products")).toBe(1);
  });

  it("a saved scan keeps the image facts and components, never the image", async () => {
    const [release] = await listReleases(a.db, ids.products);
    expect(release).toMatchObject({ image_name: image.name, image_sha256: image.sha256, image_size: image.size, scanner_version: "0.2.0" });
    expect(release.tracked_components).toEqual(["busybox", "dropbear", "openssl"]);
    // Saving again replaces the component list rather than adding to it.
    await saveScan(a.db, ids.releases, { ...report, components: report.components.slice(0, 1) }, image);
    expect(await listComponents(a.db, ids.releases)).toHaveLength(1);
  });

  it("deleting a product deletes its versions, components and decisions", async () => {
    expect(await deleteProduct(a.db, ids.products)).toBe(true);
    for (const t of ["products", "releases", "components", "decisions"]) expect(await count(a.db, t), t).toBe(0);
    expect(await count(a.db, "manual_advisories")).toBe(1);
  });
});
