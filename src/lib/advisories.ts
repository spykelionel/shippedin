// The advisory file written by jobs/advisories/build.py and published on the data branch.
// Its text comes from CISA and CVE records: it is data, shown escaped, never followed.
import type { AffectedBlock, VersionEntry } from "./match";

export type CveAdvisory = {
  cve_id: string;
  component: string;
  name: string;
  description: string;
  date_added: string;
  due_date: string;
  known_ransomware: string;
  required_action: string;
  cve_url: string;
  record_status: string;
  affected: AffectedBlock[];
};

export type AdvisoryFile = {
  generated_at: string;
  catalog_version: string;
  components: string[];
  advisories: CveAdvisory[];
};

export const ADVISORIES_URL = process.env.SHIPPEDIN_ADVISORIES_URL ?? "";

// The job runs daily. Past this age the dashboard says the file may be out of date.
export const STALE_AFTER_MS = 2 * 24 * 60 * 60 * 1000;

const CVE = /^CVE-\d{4}-\d{4,}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const text = (value: unknown, max = 2000) => (typeof value === "string" ? value.slice(0, max) : "");

function entry(value: unknown): VersionEntry | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (typeof v.version !== "string" || typeof v.status !== "string") return null;
  const out: VersionEntry = { version: v.version.slice(0, 60), status: v.status.slice(0, 20) };
  if (typeof v.versionType === "string") out.versionType = v.versionType.slice(0, 20);
  if (typeof v.lessThan === "string") out.lessThan = v.lessThan.slice(0, 60);
  if (typeof v.lessThanOrEqual === "string") out.lessThanOrEqual = v.lessThanOrEqual.slice(0, 60);
  return out;
}

function block(value: unknown): AffectedBlock | null {
  if (!value || typeof value !== "object") return null;
  const b = value as Record<string, unknown>;
  const versions = Array.isArray(b.versions) ? b.versions.map(entry).filter((e): e is VersionEntry => e !== null) : [];
  return { defaultStatus: typeof b.defaultStatus === "string" ? b.defaultStatus : undefined, versions };
}

// Checks the shape and drops anything malformed, so a bad file cannot break the page.
// Throws only when the file as a whole is not an advisory file.
export function parseAdvisoryFile(raw: unknown): AdvisoryFile {
  if (!raw || typeof raw !== "object") throw new Error("The advisory file is not valid.");
  const file = raw as Record<string, unknown>;
  if (file.schema !== 1 || !Array.isArray(file.advisories)) throw new Error("The advisory file is not in a format this version reads.");
  const sources = (file.sources ?? {}) as { kev?: { catalog_version?: unknown } };
  const advisories: CveAdvisory[] = [];
  for (const value of file.advisories) {
    if (!value || typeof value !== "object") continue;
    const a = value as Record<string, unknown>;
    if (typeof a.cve_id !== "string" || !CVE.test(a.cve_id) || typeof a.component !== "string") continue;
    advisories.push({
      cve_id: a.cve_id,
      component: a.component.slice(0, 60),
      name: text(a.name, 300),
      description: text(a.description),
      date_added: DATE.test(text(a.date_added)) ? text(a.date_added) : "",
      due_date: DATE.test(text(a.due_date)) ? text(a.due_date) : "",
      known_ransomware: text(a.known_ransomware, 40),
      required_action: text(a.required_action),
      cve_url: `https://www.cve.org/CVERecord?id=${a.cve_id}`,
      record_status: text(a.record_status, 40),
      affected: Array.isArray(a.affected) ? a.affected.map(block).filter((b): b is AffectedBlock => b !== null) : [],
    });
  }
  return {
    generated_at: text(file.generated_at, 40),
    catalog_version: text(sources.kev?.catalog_version, 40),
    components: Array.isArray(file.components) ? file.components.filter((c): c is string => typeof c === "string") : [],
    advisories,
  };
}

export async function fetchAdvisories(url = ADVISORIES_URL): Promise<AdvisoryFile> {
  if (!url) throw new Error("No advisory file is set up for this site.");
  // An https address, or a path on this site (a local copy under public/ for testing).
  if (!/^https:\/\/|^\/(?!\/)/.test(url)) throw new Error("The advisory file address is not set up correctly.");
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Could not load the advisory file (status ${response.status}).`);
  return parseAdvisoryFile(await response.json());
}

export function isStale(file: AdvisoryFile, now = Date.now()): boolean {
  const at = Date.parse(file.generated_at);
  return Number.isNaN(at) || now - at > STALE_AFTER_MS;
}
