// Loads everything the dashboard and the incident page need, in the browser.
// The advisory file and the user's rows load side by side; a failed file still leaves manual
// advisories working.
import { type AdvisoryFile, fetchAdvisories } from "./advisories";
import type { AnyAdvisory, ExposureComponent, ExposureRelease } from "./exposure";
import { manualBlocks } from "./match";
import {
  type Db,
  type Decision,
  type Incident,
  type ManualAdvisory,
  listAllReleases,
  listComponentsForReleases,
  listDecisions,
  listIncidents,
  listManualAdvisories,
} from "./db/queries";

export type AdvisoryDetail = {
  description: string;
  source: string;
  sourceUrl: string | null;
  required_action: string;
  date_added: string;
  due_date: string;
  known_ransomware: string;
};

export type ExposureData = {
  file: AdvisoryFile | null;
  fileError: string;
  manual: ManualAdvisory[];
  advisories: AnyAdvisory[];
  details: Map<string, AdvisoryDetail>;
  releases: ExposureRelease[];
  components: ExposureComponent[];
  decisions: Decision[];
  incidents: Incident[];
};

export const cveKey = (cve: string) => `cve:${cve}`;
export const manualKey = (id: number) => `manual:${id}`;

export function incidentKey(i: { cve_id: string | null; manual_advisory_id: number | null }): string {
  return i.cve_id ? cveKey(i.cve_id) : manualKey(i.manual_advisory_id!);
}

export function toAdvisories(file: AdvisoryFile | null, manual: ManualAdvisory[]) {
  const advisories: AnyAdvisory[] = [];
  const details = new Map<string, AdvisoryDetail>();
  for (const m of manual) {
    const key = manualKey(m.id);
    advisories.push({ key, cve_id: null, manual_id: m.id, title: m.title, component: m.component, blocks: manualBlocks(m) });
    details.set(key, {
      description: "",
      source: m.source_url ? `Entered by you from ${m.source_url}` : "Entered by you",
      sourceUrl: m.source_url,
      required_action: "",
      date_added: m.received_on ?? m.created_at.slice(0, 10),
      due_date: "",
      known_ransomware: "",
    });
  }
  for (const a of file?.advisories ?? []) {
    const key = cveKey(a.cve_id);
    advisories.push({ key, cve_id: a.cve_id, manual_id: null, title: a.name || a.cve_id, component: a.component, blocks: a.affected });
    details.set(key, {
      description: a.description,
      source: "CISA Known Exploited Vulnerabilities catalogue, ranges from the CVE record",
      sourceUrl: a.cve_url,
      required_action: a.required_action,
      date_added: a.date_added,
      due_date: a.due_date,
      known_ransomware: a.known_ransomware,
    });
  }
  return { advisories, details };
}

function message(problem: unknown): string {
  return problem instanceof Error ? problem.message : "Could not load the advisory file.";
}

export async function loadExposureData(db: Db): Promise<ExposureData> {
  const [fileResult, manual, rows, decisions, incidents] = await Promise.all([
    fetchAdvisories().then(
      (file) => ({ file, fileError: "" }),
      (problem: unknown) => ({ file: null, fileError: message(problem) }),
    ),
    listManualAdvisories(db),
    listAllReleases(db),
    listDecisions(db),
    listIncidents(db),
  ]);
  const releases: ExposureRelease[] = rows.map((r) => ({
    id: r.id,
    product_id: r.product_id,
    product_name: r.products?.name ?? "Product",
    version: r.version,
    units_sold: r.units_sold,
    tracked_components: r.tracked_components,
  }));
  const components = await listComponentsForReleases(
    db,
    rows.filter((r) => r.tracked_components !== null).map((r) => r.id),
  );
  const { advisories, details } = toAdvisories(fileResult.file, manual);
  return { ...fileResult, manual, advisories, details, releases, components, decisions, incidents };
}
