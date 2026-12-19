"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, useCallback, useEffect, useState } from "react";
import { backend } from "@/lib/backend/client";
import {
  createRelease,
  deleteProduct,
  deleteRelease,
  getProduct,
  listComponents,
  listComponentsForReleases,
  listReleases,
  updateProduct,
  updateRelease,
  type Product,
  type Release,
  type ReleaseInput,
  type SavedComponent,
} from "@/lib/db/queries";
import { compareReleases, type Cell, type Comparison } from "@/lib/compare";
import { formatBytes } from "@/lib/scan/format";
import { ProductForm } from "../products/products-panel";
import styles from "../ui.module.css";

function message(problem: unknown): string {
  return problem instanceof Error ? problem.message : "Something went wrong. Try again.";
}

const dateText = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export function ProductPanel() {
  const router = useRouter();
  const id = Number(useSearchParams().get("id"));
  const valid = Number.isInteger(id) && id > 0;
  const [product, setProduct] = useState<Product | null | undefined>(undefined);
  const [releases, setReleases] = useState<Release[] | null>(null);
  const [error, setError] = useState("");
  const [editingProduct, setEditingProduct] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  const load = useCallback(() => {
    const db = backend();
    return Promise.all([getProduct(db, id), listReleases(db, id)] as const);
  }, [id]);

  const reload = async () => {
    const [p, r] = await load();
    setProduct(p);
    setReleases(r);
  };

  useEffect(() => {
    if (!valid) return;
    let live = true;
    load().then(
      ([p, r]) => {
        if (!live) return;
        setProduct(p);
        setReleases(r);
      },
      (problem: unknown) => live && setError(message(problem)),
    );
    return () => {
      live = false;
    };
  }, [load, valid]);

  async function run(action: () => Promise<unknown>) {
    setError("");
    try {
      await action();
      await reload();
      return true;
    } catch (problem) {
      setError(message(problem));
      return false;
    }
  }

  if (!valid || product === null) {
    return (
      <>
        <h1>Product not found</h1>
        <p>
          It may have been deleted. Go back to <Link href="/products">your products</Link>.
        </p>
      </>
    );
  }
  if (product === undefined) {
    return error ? (
      <p role="alert" className={styles.error}>
        {error}
      </p>
    ) : (
      <p role="status">Loading product...</p>
    );
  }

  async function removeProduct(p: Product) {
    if (!window.confirm(`Delete ${p.name}? This also deletes its shipped versions, saved scans and decisions.`)) return;
    setError("");
    try {
      await deleteProduct(backend(), p.id);
      router.push("/products");
    } catch (problem) {
      setError(message(problem));
    }
  }

  async function removeRelease(r: Release) {
    if (!window.confirm(`Delete version ${r.version}? This also deletes its saved scan and decisions.`)) return;
    await run(() => deleteRelease(backend(), r.id));
  }

  const totalUnits = (releases ?? []).reduce((sum, r) => sum + (r.units_sold ?? 0), 0);

  return (
    <>
      {editingProduct ? (
        <ProductForm
          initial={product}
          submitLabel="Save"
          onCancel={() => setEditingProduct(false)}
          onSubmit={async (input) => {
            const ok = await run(() => updateProduct(backend(), product.id, input));
            if (ok) setEditingProduct(false);
            return ok;
          }}
        />
      ) : (
        <>
          <h1>{product.name}</h1>
          <p>
            {product.category ?? "No category"}.{" "}
            <button type="button" className={styles.link} onClick={() => setEditingProduct(true)}>
              Edit product
            </button>{" "}
            <button type="button" className={styles.link} onClick={() => removeProduct(product)}>
              Delete product
            </button>
          </p>
        </>
      )}

      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}

      <section aria-labelledby="versions-heading">
        <h2 id="versions-heading">Shipped versions</h2>
        {releases === null ? (
          <p role="status">Loading shipped versions...</p>
        ) : releases.length === 0 ? (
          <p className={styles.empty}>No shipped versions yet. Add one below.</p>
        ) : (
          <>
            <p>
              {releases.length} {releases.length === 1 ? "version" : "versions"}, {totalUnits.toLocaleString()} units sold in all.
            </p>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Version</th>
                    <th scope="col">Released</th>
                    <th scope="col">Units sold</th>
                    <th scope="col">Scan</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {releases.map((r) =>
                    editing === r.id ? (
                      <tr key={r.id}>
                        <td colSpan={5}>
                          <ReleaseForm
                            initial={r}
                            submitLabel="Save"
                            onCancel={() => setEditing(null)}
                            onSubmit={async (input) => {
                              const ok = await run(() => updateRelease(backend(), r.id, input));
                              if (ok) setEditing(null);
                              return ok;
                            }}
                          />
                        </td>
                      </tr>
                    ) : (
                      <Fragment key={r.id}>
                        <tr>
                          <th scope="row">{r.version}</th>
                          <td>{r.released_on ? dateText(r.released_on) : "-"}</td>
                          <td>{r.units_sold === null ? "-" : r.units_sold.toLocaleString()}</td>
                          <td>
                            {r.scanned_at ? (
                              <>
                                Scanned {dateText(r.scanned_at)}.{" "}
                                <button type="button" className={styles.link} aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
                                  {open === r.id ? "Hide" : "Show"} components<span className="sr-only"> of version {r.version}</span>
                                </button>{" "}
                                <Link href={`/scan?release=${r.id}`}>
                                  Scan again<span className="sr-only"> version {r.version}</span>
                                </Link>
                              </>
                            ) : (
                              <>
                                Not scanned.{" "}
                                <Link href={`/scan?release=${r.id}`}>
                                  Scan firmware<span className="sr-only"> for version {r.version}</span>
                                </Link>
                              </>
                            )}
                          </td>
                          <td>
                            <div className={styles.actions}>
                              <button type="button" className={styles.link} onClick={() => setEditing(r.id)}>
                                Edit<span className="sr-only"> version {r.version}</span>
                              </button>
                              <button type="button" className={styles.link} onClick={() => removeRelease(r)}>
                                Delete<span className="sr-only"> version {r.version}</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                        {open === r.id && (
                          <tr className={styles.details}>
                            <td colSpan={5}>
                              <SavedScan release={r} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {releases && releases.filter((r) => r.scanned_at).length >= 2 && <Compare releases={releases} />}

      <section aria-labelledby="add-version-heading">
        <h2 id="add-version-heading">Add a shipped version</h2>
        <ReleaseForm submitLabel="Add version" onSubmit={(input) => run(() => createRelease(backend(), product.id, input))} />
      </section>
    </>
  );
}

function SavedScan({ release }: { release: Release }) {
  const [components, setComponents] = useState<SavedComponent[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    listComponents(backend(), release.id).then(setComponents, (p: unknown) => setError(message(p)));
  }, [release.id]);

  const tracked = release.tracked_components ?? [];
  const found = new Set((components ?? []).map((c) => c.name));
  const notSeen = tracked.filter((name) => !found.has(name));

  return (
    <>
      <dl className={styles.facts}>
        <dt>Image</dt>
        <dd>
          {release.image_name ?? "-"}, {release.image_size ? formatBytes(release.image_size) : "-"}
        </dd>
        <dt>SHA-256</dt>
        <dd>
          <code className={styles.hash}>{release.image_sha256}</code>
        </dd>
        <dt>Scanner</dt>
        <dd>version {release.scanner_version}</dd>
      </dl>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {components === null ? (
        !error && <p role="status">Loading components...</p>
      ) : (
        <>
          <p className={styles.coverage}>
            {components.length} of {tracked.length} tracked components found.
          </p>
          {components.length > 0 && (
            <table className={styles.table}>
              <caption>Found components, with the file and text that prove each version</caption>
              <thead>
                <tr>
                  <th scope="col">Result</th>
                  <th scope="col">Component</th>
                  <th scope="col">Version</th>
                  <th scope="col">File in image</th>
                  <th scope="col">Proving text</th>
                </tr>
              </thead>
              <tbody>
                {components.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <span className={styles.found}>
                        <span aria-hidden="true">■ </span>Found
                      </span>
                    </td>
                    <th scope="row">{c.name}</th>
                    <td>{c.version}</td>
                    <td>
                      <code>{c.file_path}</code>
                    </td>
                    <td>
                      <code>{c.evidence}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {notSeen.length > 0 && (
            <p>
              <span aria-hidden="true">□ </span>Not seen (may still be present): {notSeen.join(", ")}.
            </p>
          )}
        </>
      )}
    </>
  );
}

function ReleaseForm(props: {
  initial?: ReleaseInput;
  submitLabel: string;
  onSubmit: (input: ReleaseInput) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const [version, setVersion] = useState(props.initial?.version ?? "");
  const [releasedOn, setReleasedOn] = useState(props.initial?.released_on ?? "");
  const [units, setUnits] = useState(props.initial?.units_sold?.toString() ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const key = props.submitLabel.replace(/\s/g, "-");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const unitsSold = units.trim() === "" ? null : Number(units);
    if (unitsSold !== null && (!Number.isSafeInteger(unitsSold) || unitsSold < 0)) {
      setProblem("Units sold must be a whole number, 0 or more.");
      return;
    }
    setProblem("");
    setBusy(true);
    const ok = await props.onSubmit({ version: version.trim(), released_on: releasedOn || null, units_sold: unitsSold });
    setBusy(false);
    if (ok && !props.initial) {
      setVersion("");
      setReleasedOn("");
      setUnits("");
    }
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <div className={styles.field}>
        <label htmlFor={`version-${key}`}>Firmware version</label>
        <input id={`version-${key}`} required maxLength={60} value={version} onChange={(e) => setVersion(e.target.value)} />
      </div>
      <div className={styles.field}>
        <label htmlFor={`released-${key}`}>Released on (optional)</label>
        <input id={`released-${key}`} type="date" value={releasedOn} onChange={(e) => setReleasedOn(e.target.value)} />
      </div>
      <div className={styles.field}>
        <label htmlFor={`units-${key}`}>Units sold (optional)</label>
        <input id={`units-${key}`} inputMode="numeric" pattern="[0-9]*" value={units} onChange={(e) => setUnits(e.target.value)} />
      </div>
      <button type="submit" className={styles.button} disabled={busy}>
        {busy ? "Saving..." : props.submitLabel}
      </button>
      {props.onCancel && (
        <button type="button" className={styles.secondary} onClick={props.onCancel}>
          Cancel
        </button>
      )}
      {problem && (
        <p role="alert" className={styles.error}>
          {problem}
        </p>
      )}
    </form>
  );
}

function Compare({ releases }: { releases: Release[] }) {
  const scanned = releases.filter((r) => r.scanned_at);
  // Reload when a version is added, removed or scanned again.
  const key = scanned.map((r) => `${r.id}:${r.scanned_at}`).join(",");
  const [result, setResult] = useState<{ key: string; comparison: Comparison } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    const ids = key.split(",").map((part) => Number(part.split(":")[0]));
    listComponentsForReleases(backend(), ids).then(
      (components) => live && setResult({ key, comparison: compareReleases(scanned, components) }),
      (problem: unknown) => live && setError(message(problem)),
    );
    return () => {
      live = false;
    };
    // scanned is derived from releases; key captures every change that matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const comparison = result?.comparison;
  const changed = comparison?.rows.filter((r) => r.differs).length ?? 0;

  return (
    <section aria-labelledby="compare-heading">
      <h2 id="compare-heading">Compare shipped versions</h2>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {!comparison ? (
        !error && <p role="status">Loading the comparison...</p>
      ) : (
        <>
          <p>
            {comparison.columns.length} scanned versions, oldest first. {changed} of {comparison.rows.length} found components{" "}
            {changed === 1 ? "differs" : "differ"} between versions.
          </p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <caption>Component versions in each shipped version, with the file that proves each one</caption>
              <thead>
                <tr>
                  <th scope="col">Component</th>
                  {comparison.columns.map((c) => (
                    <th scope="col" key={c.id}>
                      {c.version}
                      {c.released_on && <span className={styles.hint}> ({c.released_on.slice(0, 4)})</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {comparison.rows.map((row) => (
                  <tr key={row.component}>
                    <th scope="row">
                      {row.component}
                      {row.differs && (
                        <>
                          <br />
                          <strong>
                            <span aria-hidden="true">▲ </span>Differs
                          </strong>
                        </>
                      )}
                    </th>
                    {row.cells.map((cell, i) => (
                      <td key={comparison.columns[i].id}>
                        <CompareCell cell={cell} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {comparison.neverSeen.length > 0 && (
            <p>
              <span aria-hidden="true">□ </span>Not seen in any of these versions (may still be present): {comparison.neverSeen.join(", ")}.
            </p>
          )}
        </>
      )}
    </section>
  );
}

function CompareCell({ cell }: { cell: Cell }) {
  if (cell.kind === "not_seen") {
    return (
      <span>
        <span aria-hidden="true">□ </span>Not seen
      </span>
    );
  }
  if (cell.kind === "not_tracked") return <span className={styles.hint}>Not checked by that scan</span>;
  return (
    <>
      <span className={styles.found}>
        <span aria-hidden="true">■ </span>
        {cell.version}
      </span>
      <br />
      <code title={cell.evidence}>{cell.path}</code>
    </>
  );
}
