// Which shipped versions an advisory reaches, from the saved scans. Plain code, no model.
import { type AffectedBlock, matchBlocks } from "./match";

export type Result = "in_range" | "outside_range" | "not_seen" | "cannot_tell";

export const RESULT_LABEL: Record<Result, string> = {
  in_range: "In affected range",
  outside_range: "Outside affected range",
  not_seen: "Not seen",
  cannot_tell: "Cannot tell",
};

// Shape as well as words, so the result never depends on colour.
export const RESULT_MARK: Record<Result, string> = {
  in_range: "▲",
  outside_range: "○",
  not_seen: "□",
  cannot_tell: "?",
};

// An advisory from the file (cve) or one the user typed in (manual), in one shape.
export type AnyAdvisory = {
  key: string; // "cve:CVE-2024-1086" or "manual:12"
  cve_id: string | null;
  manual_id: number | null;
  title: string;
  component: string;
  blocks: AffectedBlock[];
};

export type ExposureRelease = {
  id: number;
  product_id: number;
  product_name: string;
  version: string;
  units_sold: number | null;
  tracked_components: string[] | null;
};

export type ExposureComponent = { release_id: number; name: string; version: string; file_path: string; evidence: string };

export type ReleaseExposure = {
  release: ExposureRelease;
  result: Result;
  why: string;
  found: ExposureComponent | null;
};

export type AdvisoryExposure = {
  advisory: AnyAdvisory;
  releases: ReleaseExposure[];
  counts: Record<Result, number>;
  unitsInRange: number;
  inRangeWithoutUnits: number; // versions in range whose units sold is not filled in
};

const norm = (name: string) => name.trim().toLowerCase();

export function exposeRelease(advisory: AnyAdvisory, release: ExposureRelease, components: ExposureComponent[]): ReleaseExposure {
  const name = norm(advisory.component);
  if (release.tracked_components === null) {
    return { release, result: "cannot_tell", why: "This version has not been scanned yet.", found: null };
  }
  const found = components.find((c) => c.release_id === release.id && norm(c.name) === name) ?? null;
  if (!found) {
    if (!release.tracked_components.some((t) => norm(t) === name)) {
      return { release, result: "cannot_tell", why: `The scan of this version did not look for ${advisory.component}.`, found: null };
    }
    return { release, result: "not_seen", why: `The scan looked for ${advisory.component} and did not find it. It may still be present.`, found: null };
  }
  const result = matchBlocks(found.version, advisory.blocks);
  const why =
    result === "in_range"
      ? `${found.name} ${found.version} is inside the affected range. A vendor may have patched it without changing the number.`
      : result === "outside_range"
        ? `${found.name} ${found.version} is outside the affected range.`
        : `${found.name} ${found.version} was found, but the advisory's range cannot be read for it.`;
  return { release, result, why, found };
}

export function exposeAdvisory(advisory: AnyAdvisory, releases: ExposureRelease[], components: ExposureComponent[]): AdvisoryExposure {
  const rows = releases.map((r) => exposeRelease(advisory, r, components));
  const counts: Record<Result, number> = { in_range: 0, outside_range: 0, not_seen: 0, cannot_tell: 0 };
  let unitsInRange = 0;
  let inRangeWithoutUnits = 0;
  for (const row of rows) {
    counts[row.result] += 1;
    if (row.result === "in_range") {
      if (row.release.units_sold === null) inRangeWithoutUnits += 1;
      else unitsInRange += row.release.units_sold;
    }
  }
  return { advisory, releases: rows, counts, unitsInRange, inRangeWithoutUnits };
}

// Advisories that reach a shipped version first, then those that cannot be told, then the rest.
// Within a group, the most units first.
export function exposeAll(advisories: AnyAdvisory[], releases: ExposureRelease[], components: ExposureComponent[]): AdvisoryExposure[] {
  const rank = (e: AdvisoryExposure) => (e.counts.in_range > 0 ? 0 : e.counts.cannot_tell > 0 ? 1 : 2);
  return advisories
    .map((a) => exposeAdvisory(a, releases, components))
    .sort((a, b) => rank(a) - rank(b) || b.unitsInRange - a.unitsInRange || b.counts.in_range - a.counts.in_range);
}
