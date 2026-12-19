// The draft notice an incident exports: a plain text document for a person to review and send.
// ShippedIn never sends or files it.
import { clocks, describeClock } from "./clocks";
import { type AdvisoryExposure, RESULT_LABEL } from "./exposure";

export const LEGAL = "Draft for review. Not legal advice. ShippedIn does not file reports.";
export const REGULATION_URL = "https://eur-lex.europa.eu/eli/reg/2024/2847/oj";

export type NoticeIncident = {
  id: number;
  aware_at: string;
  warning_sent_at: string | null;
  notification_sent_at: string | null;
  closed_at: string | null;
  notes: string | null;
};

export type NoticeDecision = { release_id: number; decision: string; reason: string; decided_at: string };

// Text from advisories and users goes into a plain text file, so it is kept on one line where a
// line matters, and control characters are removed.
function clean(value: string, oneLine = false): string {
  const stripped = value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");
  return oneLine ? stripped.replace(/\s+/g, " ").trim() : stripped.trim();
}

const when = (iso: string | null) => (iso ? new Date(iso).toISOString().replace(/\.\d{3}Z$/, "Z") : "not yet");

export function draftNotice(input: {
  incident: NoticeIncident;
  exposure: AdvisoryExposure;
  advisoryDetail: { description?: string; source?: string; required_action?: string };
  decisions: NoticeDecision[];
  now?: Date;
}): string {
  const { incident, exposure, advisoryDetail, decisions } = input;
  const a = exposure.advisory;
  const now = input.now ?? new Date();
  const lines: string[] = [];
  const push = (...l: string[]) => lines.push(...l);

  push(`DRAFT - ${LEGAL}`, "", `Vulnerability report draft for ${clean(a.cve_id ?? a.title, true)}`, "");
  push(`Prepared: ${when(now.toISOString())}`, `Reference: Regulation (EU) 2024/2847 (Cyber Resilience Act), Article 14. ${REGULATION_URL}`, "");

  push("1. Vulnerability", "");
  if (a.cve_id) push(`CVE: ${a.cve_id} (https://www.cve.org/CVERecord?id=${a.cve_id})`);
  push(`Title: ${clean(a.title, true)}`, `Component: ${clean(a.component, true)}`);
  if (advisoryDetail.source) push(`Source: ${clean(advisoryDetail.source, true)}`);
  if (advisoryDetail.description) push(`Description: ${clean(advisoryDetail.description, true)}`);
  push("");

  push("2. Shipped versions in the affected range", "");
  const inRange = exposure.releases.filter((r) => r.result === "in_range");
  if (inRange.length === 0) push("None found in range by the saved scans.");
  for (const r of inRange) {
    const units = r.release.units_sold === null ? "units not recorded" : `${r.release.units_sold} units`;
    push(`- ${clean(r.release.product_name, true)} ${clean(r.release.version, true)}: ${clean(a.component, true)} ${clean(r.found?.version ?? "", true)} at ${clean(r.found?.file_path ?? "", true)} (${units})`);
  }
  push(`Total units in range: ${exposure.unitsInRange}${exposure.inRangeWithoutUnits ? ` plus ${exposure.inRangeWithoutUnits} version(s) with units not recorded` : ""}`);
  const other = exposure.releases.filter((r) => r.result !== "in_range");
  if (other.length) {
    push("", "Other shipped versions:");
    for (const r of other) push(`- ${clean(r.release.product_name, true)} ${clean(r.release.version, true)}: ${RESULT_LABEL[r.result]}. ${r.why}`);
  }
  push("", "A version in range may already have been patched by a vendor without a change of version number.", "");

  push("3. Timeline", "");
  push(`Became aware: ${when(incident.aware_at)}`);
  for (const c of clocks(incident, now.getTime())) {
    push(`${c.label} (${c.hours} h): due ${when(c.due.toISOString())}, sent ${when(c.sentAt?.toISOString() ?? null)}. ${describeClock(c)}.`);
  }
  push(`Closed: ${when(incident.closed_at)}`, "");

  push("4. Decisions recorded", "");
  if (decisions.length === 0) push("No decisions recorded yet.");
  const versions = new Map(exposure.releases.map((r) => [r.release.id, `${r.release.product_name} ${r.release.version}`]));
  for (const d of decisions) {
    push(`- ${when(d.decided_at)} ${clean(versions.get(d.release_id) ?? `version ${d.release_id}`, true)}: ${clean(d.decision, true)}. ${clean(d.reason, true)}`);
  }
  push("");

  push("5. Mitigation and notes", "");
  if (advisoryDetail.required_action) push(`Advisory's required action: ${clean(advisoryDetail.required_action, true)}`);
  push(incident.notes ? clean(incident.notes) : "No notes yet.", "");

  push(`DRAFT - ${LEGAL}`);
  return lines.join("\n") + "\n";
}
