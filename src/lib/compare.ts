// Side-by-side comparison of the saved scans of several shipped versions of one product.

export type CompareRelease = { id: number; version: string; released_on: string | null; tracked_components: string[] | null };
export type CompareComponent = { release_id: number; name: string; version: string; file_path: string; evidence: string };

export type Cell =
  | { kind: "found"; version: string; path: string; evidence: string }
  | { kind: "not_seen" } // tracked by that scan and not found: it may still be present
  | { kind: "not_tracked" }; // that scan's scanner did not look for it

export type CompareRow = { component: string; cells: Cell[]; differs: boolean };

export type Comparison = {
  columns: CompareRelease[];
  rows: CompareRow[]; // components found in at least one version
  neverSeen: string[]; // tracked but found in none of the versions
};

// Oldest first: by release date when both have one, otherwise in the order they were added.
function byAge(a: CompareRelease, b: CompareRelease): number {
  if (a.released_on && b.released_on && a.released_on !== b.released_on) return a.released_on < b.released_on ? -1 : 1;
  return a.id - b.id;
}

export function compareReleases(releases: CompareRelease[], components: CompareComponent[]): Comparison {
  const columns = releases.filter((r) => r.tracked_components !== null).sort(byAge);
  const found = new Map<string, Map<number, CompareComponent>>();
  for (const c of components) {
    if (!found.has(c.name)) found.set(c.name, new Map());
    found.get(c.name)!.set(c.release_id, c);
  }
  const tracked = new Set(columns.flatMap((r) => r.tracked_components ?? []));

  const rows: CompareRow[] = [...found.keys()].sort().map((name) => {
    const cells: Cell[] = columns.map((r) => {
      const hit = found.get(name)!.get(r.id);
      if (hit) return { kind: "found", version: hit.version, path: hit.file_path, evidence: hit.evidence };
      return r.tracked_components!.includes(name) ? { kind: "not_seen" } : { kind: "not_tracked" };
    });
    const values = new Set(cells.filter((c) => c.kind !== "not_tracked").map((c) => (c.kind === "found" ? c.version : "not seen")));
    return { component: name, cells, differs: values.size > 1 };
  });

  const neverSeen = [...tracked].filter((name) => !found.has(name)).sort();
  return { columns, rows, neverSeen };
}
