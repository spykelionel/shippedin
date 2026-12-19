// Data access for products, shipped versions (releases) and saved scans.
// Every function takes a client, so the pages and the two-user access test run the same code.
// Row level security decides what each call can see: these functions never filter by owner.
import type { BackendClient } from "@aws-amplifygen3/backend-client-js";
import type { ImageFacts, ScanReport } from "@/lib/scan/types";

export type Db = BackendClient;

export type Product = { id: number; name: string; category: string | null; created_at: string };

export type Release = {
  id: number;
  product_id: number;
  version: string;
  released_on: string | null;
  units_sold: number | null;
  image_name: string | null;
  image_sha256: string | null;
  image_size: number | null;
  scanned_at: string | null;
  scanner_version: string | null;
  tracked_components: string[] | null;
  created_at: string;
};

export type SavedComponent = { id: number; release_id: number; name: string; version: string; file_path: string; evidence: string };

export type ProductInput = { name: string; category: string | null };
export type ReleaseInput = { version: string; released_on: string | null; units_sold: number | null };

// A database error with a sentence a user can act on. `code` is kept for tests and logs.
export class DbError extends Error {
  constructor(
    message: string,
    readonly code: string | undefined,
  ) {
    super(message);
    this.name = "DbError";
  }
}

type PgError = { code?: string; message?: string } | null;

function fail(error: PgError, action: string): never {
  const code = error?.code;
  if (code === "WRITE_CONFLICT" || code === "23505") {
    throw new DbError(`Could not ${action}: it already exists, or the item it belongs to was not found.`, code);
  }
  if (code === "23514" || code === "22023" || code === "22001") throw new DbError(`Could not ${action}: a value is too long or not allowed.`, code);
  if (code === "42501") throw new DbError(`Could not ${action}: you are not signed in.`, code);
  if (code === "P0002") throw new DbError(`Could not ${action}: that shipped version was not found.`, code);
  throw new DbError(`Could not ${action}. Try again.`, code);
}

const RELEASE_COLUMNS =
  "id, product_id, version, released_on, units_sold, image_name, image_sha256, image_size, scanned_at, scanner_version, tracked_components, created_at";

export async function listProducts(db: Db): Promise<Product[]> {
  const { data, error } = await db.from("products").select("id, name, category, created_at").order("name");
  if (error) fail(error, "load your products");
  return (data ?? []) as Product[];
}

export async function getProduct(db: Db, id: number): Promise<Product | null> {
  const { data, error } = await db.from("products").select("id, name, category, created_at").eq("id", id).maybeSingle();
  if (error) fail(error, "load the product");
  return (data as Product | null) ?? null;
}

export async function createProduct(db: Db, input: ProductInput): Promise<Product> {
  const { data, error } = await db.from("products").insert(input).select("id, name, category, created_at").single();
  if (error) fail(error, "add the product");
  return data as Product;
}

export async function updateProduct(db: Db, id: number, input: ProductInput): Promise<boolean> {
  const { data, error } = await db.from("products").update(input).eq("id", id).select("id");
  if (error) fail(error, "save the product");
  return (data ?? []).length === 1;
}

// Deletes the product with its shipped versions, their components and decisions (cascade in the database).
export async function deleteProduct(db: Db, id: number): Promise<boolean> {
  const { data, error } = await db.from("products").delete().eq("id", id).select("id");
  if (error) fail(error, "delete the product");
  return (data ?? []).length === 1;
}

export async function listReleases(db: Db, productId: number): Promise<Release[]> {
  const { data, error } = await db.from("releases").select(RELEASE_COLUMNS).eq("product_id", productId).order("released_on", { ascending: false, nullsFirst: false }).order("id", { ascending: false });
  if (error) fail(error, "load the shipped versions");
  return (data ?? []) as Release[];
}

export async function listAllReleases(db: Db): Promise<(Release & { products: { name: string } | null })[]> {
  const { data, error } = await db.from("releases").select(`${RELEASE_COLUMNS}, products(name)`).order("id");
  if (error) fail(error, "load the shipped versions");
  // A many-to-one embed comes back as one object (or null), not an array.
  return (data ?? []) as unknown as (Release & { products: { name: string } | null })[];
}

export async function createRelease(db: Db, productId: number, input: ReleaseInput): Promise<Release> {
  const { data, error } = await db.from("releases").insert({ product_id: productId, ...input }).select(RELEASE_COLUMNS).single();
  if (error) fail(error, "add the shipped version");
  return data as Release;
}

export async function updateRelease(db: Db, id: number, input: ReleaseInput): Promise<boolean> {
  const { data, error } = await db.from("releases").update(input).eq("id", id).select("id");
  if (error) fail(error, "save the shipped version");
  return (data ?? []).length === 1;
}

export async function deleteRelease(db: Db, id: number): Promise<boolean> {
  const { data, error } = await db.from("releases").delete().eq("id", id).select("id");
  if (error) fail(error, "delete the shipped version");
  return (data ?? []).length === 1;
}

export async function listComponents(db: Db, releaseId: number): Promise<SavedComponent[]> {
  const { data, error } = await db.from("components").select("id, release_id, name, version, file_path, evidence").eq("release_id", releaseId).order("name");
  if (error) fail(error, "load the components");
  return (data ?? []) as SavedComponent[];
}

// Components of several shipped versions at once, for the side-by-side comparison.
export async function listComponentsForReleases(db: Db, releaseIds: number[]): Promise<SavedComponent[]> {
  if (releaseIds.length === 0) return [];
  const { data, error } = await db.from("components").select("id, release_id, name, version, file_path, evidence").in("release_id", releaseIds);
  if (error) fail(error, "load the components");
  return (data ?? []) as SavedComponent[];
}

// Saves a scan onto a shipped version: the image's name, hash and size, the scanner version, the
// tracked list (for "Not seen") and the components found. Never the firmware itself.
export async function saveScan(db: Db, releaseId: number, report: ScanReport, image: ImageFacts): Promise<void> {
  if (report.status !== "ok") throw new DbError("Only a completed scan can be saved. This image is not supported.", undefined);
  const tracked = [...report.components.map((c) => c.name), ...report.not_seen.map((c) => c.name)];
  const { error } = await db.rpc("save_scan", {
    p_release_id: releaseId,
    p_image_name: image.name.slice(0, 255),
    p_image_sha256: image.sha256,
    p_image_size: image.size,
    p_scanner_version: report.scanner_version,
    p_tracked: tracked,
    p_components: report.components.map(({ name, version, path, evidence }) => ({ name, version, path, evidence })),
  });
  if (error) fail(error, "save the scan");
}

// Advisories the user enters by hand, for a component or a source the advisory file does not cover.
export type ManualAdvisory = {
  id: number;
  title: string;
  component: string;
  range_start: string | null;
  range_end: string | null;
  fixed_in: string | null;
  source_url: string | null;
  received_on: string | null;
  created_at: string;
};
export type ManualAdvisoryInput = Omit<ManualAdvisory, "id" | "created_at">;

const MANUAL_COLUMNS = "id, title, component, range_start, range_end, fixed_in, source_url, received_on, created_at";

export async function listManualAdvisories(db: Db): Promise<ManualAdvisory[]> {
  const { data, error } = await db.from("manual_advisories").select(MANUAL_COLUMNS).order("created_at", { ascending: false });
  if (error) fail(error, "load your advisories");
  return (data ?? []) as ManualAdvisory[];
}

export async function createManualAdvisory(db: Db, input: ManualAdvisoryInput): Promise<ManualAdvisory> {
  const { data, error } = await db.from("manual_advisories").insert(input).select(MANUAL_COLUMNS).single();
  if (error) fail(error, "add the advisory");
  return data as ManualAdvisory;
}

export async function updateManualAdvisory(db: Db, id: number, input: ManualAdvisoryInput): Promise<boolean> {
  const { data, error } = await db.from("manual_advisories").update(input).eq("id", id).select("id");
  if (error) fail(error, "save the advisory");
  return (data ?? []).length === 1;
}

// Deletes the advisory with its decisions and incidents (cascade in the database).
export async function deleteManualAdvisory(db: Db, id: number): Promise<boolean> {
  const { data, error } = await db.from("manual_advisories").delete().eq("id", id).select("id");
  if (error) fail(error, "delete the advisory");
  return (data ?? []).length === 1;
}

// One advisory reference: a CVE from the advisory file or a manual advisory id.
export type AdvisoryRef = { cve_id: string; manual_advisory_id?: never } | { manual_advisory_id: number; cve_id?: never };

function refColumns(ref: AdvisoryRef) {
  return ref.cve_id ? { cve_id: ref.cve_id, manual_advisory_id: null } : { cve_id: null, manual_advisory_id: ref.manual_advisory_id };
}

export type Decision = {
  id: number;
  release_id: number;
  cve_id: string | null;
  manual_advisory_id: number | null;
  result: "in_range" | "outside_range" | "not_seen" | "cannot_tell";
  decision: string;
  reason: string;
  decided_at: string;
};
export type DecisionInput = { release_id: number; result: Decision["result"]; decision: string; reason: string };

const DECISION_COLUMNS = "id, release_id, cve_id, manual_advisory_id, result, decision, reason, decided_at";

export async function listDecisions(db: Db): Promise<Decision[]> {
  const { data, error } = await db.from("decisions").select(DECISION_COLUMNS).order("decided_at", { ascending: false });
  if (error) fail(error, "load your decisions");
  return (data ?? []) as Decision[];
}

// Decisions are a record: a new one is added each time, and the latest one counts.
export async function recordDecision(db: Db, ref: AdvisoryRef, input: DecisionInput): Promise<Decision> {
  const { data, error } = await db.from("decisions").insert({ ...refColumns(ref), ...input }).select(DECISION_COLUMNS).single();
  if (error) fail(error, "record the decision");
  return data as Decision;
}

export type Incident = {
  id: number;
  cve_id: string | null;
  manual_advisory_id: number | null;
  aware_at: string;
  warning_sent_at: string | null;
  notification_sent_at: string | null;
  closed_at: string | null;
  notes: string | null;
  created_at: string;
};
export type IncidentUpdate = Partial<Pick<Incident, "aware_at" | "warning_sent_at" | "notification_sent_at" | "closed_at" | "notes">>;

const INCIDENT_COLUMNS = "id, cve_id, manual_advisory_id, aware_at, warning_sent_at, notification_sent_at, closed_at, notes, created_at";

export async function listIncidents(db: Db): Promise<Incident[]> {
  const { data, error } = await db.from("incidents").select(INCIDENT_COLUMNS).order("aware_at", { ascending: false });
  if (error) fail(error, "load your incidents");
  return (data ?? []) as Incident[];
}

export async function getIncident(db: Db, id: number): Promise<Incident | null> {
  const { data, error } = await db.from("incidents").select(INCIDENT_COLUMNS).eq("id", id).maybeSingle();
  if (error) fail(error, "load the incident");
  return (data as Incident | null) ?? null;
}

export async function startIncident(db: Db, ref: AdvisoryRef, aware_at: string): Promise<Incident> {
  const { data, error } = await db.from("incidents").insert({ ...refColumns(ref), aware_at }).select(INCIDENT_COLUMNS).single();
  if (error) fail(error, "start the incident");
  return data as Incident;
}

export async function updateIncident(db: Db, id: number, input: IncidentUpdate): Promise<boolean> {
  const { data, error } = await db.from("incidents").update(input).eq("id", id).select("id");
  if (error) fail(error, "save the incident");
  return (data ?? []).length === 1;
}

export async function deleteIncident(db: Db, id: number): Promise<boolean> {
  const { data, error } = await db.from("incidents").delete().eq("id", id).select("id");
  if (error) fail(error, "delete the incident");
  return (data ?? []).length === 1;
}
