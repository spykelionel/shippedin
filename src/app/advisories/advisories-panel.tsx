"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { backend } from "@/lib/backend/client";
import {
  createManualAdvisory,
  deleteManualAdvisory,
  listAllReleases,
  listManualAdvisories,
  type ManualAdvisory,
  type ManualAdvisoryInput,
  updateManualAdvisory,
} from "@/lib/db/queries";
import { readableBound } from "@/lib/match";
import styles from "../ui.module.css";

function message(problem: unknown): string {
  return problem instanceof Error ? problem.message : "Something went wrong. Try again.";
}

function rangeText(a: ManualAdvisory): string {
  const from = a.range_start ? `from ${a.range_start}` : "";
  const to = a.fixed_in ? `before ${a.fixed_in} (fixed in ${a.fixed_in})` : a.range_end ? `up to ${a.range_end}` : a.range_start ? "and later" : "";
  return [from, to].filter(Boolean).join(" ") || "No range given: results show Cannot tell";
}

export function AdvisoriesPanel() {
  const [advisories, setAdvisories] = useState<ManualAdvisory[] | null>(null);
  const [components, setComponents] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<number | null>(null);

  const reload = useCallback(
    () =>
      Promise.all([listManualAdvisories(backend()), listAllReleases(backend())]).then(([list, releases]) => {
        setAdvisories(list);
        setComponents([...new Set(releases.flatMap((r) => r.tracked_components ?? []))].sort());
      }, (p: unknown) => setError(message(p))),
    [],
  );

  useEffect(() => {
    reload();
  }, [reload]);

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

  async function remove(a: ManualAdvisory) {
    if (!window.confirm(`Delete "${a.title}"? This also deletes its decisions and incidents.`)) return;
    await run(() => deleteManualAdvisory(backend(), a.id));
  }

  return (
    <>
      <section aria-labelledby="add-heading">
        <h2 id="add-heading">Add an advisory</h2>
        <AdvisoryForm components={components} submitLabel="Add advisory" onSubmit={(input) => run(() => createManualAdvisory(backend(), input))} />
      </section>

      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}

      <section aria-labelledby="list-heading">
        <h2 id="list-heading">Your advisories</h2>
        {advisories === null ? (
          <p role="status">Loading your advisories...</p>
        ) : advisories.length === 0 ? (
          <p className={styles.empty}>None yet. Add one above when a supplier tells you about a flaw.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Advisory</th>
                  <th scope="col">Component</th>
                  <th scope="col">Affected versions</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {advisories.map((a) =>
                  editing === a.id ? (
                    <tr key={a.id}>
                      <td colSpan={4}>
                        <AdvisoryForm
                          components={components}
                          initial={a}
                          submitLabel="Save"
                          onCancel={() => setEditing(null)}
                          onSubmit={async (input) => {
                            const ok = await run(() => updateManualAdvisory(backend(), a.id, input));
                            if (ok) setEditing(null);
                            return ok;
                          }}
                        />
                      </td>
                    </tr>
                  ) : (
                    <tr key={a.id}>
                      <th scope="row">
                        {a.title}
                        {a.source_url && (
                          <>
                            <br />
                            <a href={a.source_url} rel="noopener noreferrer" target="_blank">
                              Source
                            </a>
                          </>
                        )}
                        {a.received_on && <span className={styles.hint}> Received {a.received_on}</span>}
                      </th>
                      <td>{a.component}</td>
                      <td>{rangeText(a)}</td>
                      <td>
                        <div className={styles.actions}>
                          <Link href={`/dashboard#manual-${a.id}`}>
                            See results<span className="sr-only"> for {a.title}</span>
                          </Link>
                          <button type="button" className={styles.link} onClick={() => setEditing(a.id)}>
                            Edit<span className="sr-only"> {a.title}</span>
                          </button>
                          <button type="button" className={styles.link} onClick={() => remove(a)}>
                            Delete<span className="sr-only"> {a.title}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function AdvisoryForm(props: {
  components: string[];
  initial?: ManualAdvisoryInput;
  submitLabel: string;
  onSubmit: (input: ManualAdvisoryInput) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const init = props.initial;
  const [title, setTitle] = useState(init?.title ?? "");
  const [component, setComponent] = useState(init?.component ?? "");
  const [start, setStart] = useState(init?.range_start ?? "");
  const [end, setEnd] = useState(init?.range_end ?? "");
  const [fixed, setFixed] = useState(init?.fixed_in ?? "");
  const [source, setSource] = useState(init?.source_url ?? "");
  const [received, setReceived] = useState(init?.received_on ?? "");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const p = props.submitLabel.replace(/\W/g, "");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (![start, end, fixed].every(readableBound)) {
      setProblem("Versions start with a digit, such as 1.2.3 or 9.6p1.");
      return;
    }
    if (source.trim() && !/^https?:\/\//.test(source.trim())) {
      setProblem("The source link must start with https:// or http://.");
      return;
    }
    setProblem("");
    setBusy(true);
    const ok = await props.onSubmit({
      title: title.trim(),
      component: component.trim().toLowerCase(),
      range_start: start.trim() || null,
      range_end: end.trim() || null,
      fixed_in: fixed.trim() || null,
      source_url: source.trim() || null,
      received_on: received || null,
    });
    setBusy(false);
    if (ok && !init) {
      for (const set of [setTitle, setComponent, setStart, setEnd, setFixed, setSource, setReceived]) set("");
    }
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <div className={styles.field}>
        <label htmlFor={`t-${p}`}>Title</label>
        <input id={`t-${p}`} required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Supplier bulletin 2026-04" />
      </div>
      <div className={styles.field}>
        <label htmlFor={`c-${p}`}>Component</label>
        <input id={`c-${p}`} required maxLength={60} list={`cl-${p}`} value={component} onChange={(e) => setComponent(e.target.value)} placeholder="busybox" />
        <datalist id={`cl-${p}`}>
          {props.components.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </div>
      <div className={styles.field}>
        <label htmlFor={`s-${p}`}>First affected version</label>
        <input id={`s-${p}`} maxLength={60} value={start} onChange={(e) => setStart(e.target.value)} aria-describedby={`h-${p}`} />
      </div>
      <div className={styles.field}>
        <label htmlFor={`e-${p}`}>Last affected version</label>
        <input id={`e-${p}`} maxLength={60} value={end} onChange={(e) => setEnd(e.target.value)} aria-describedby={`h-${p}`} />
      </div>
      <div className={styles.field}>
        <label htmlFor={`f-${p}`}>Fixed in</label>
        <input id={`f-${p}`} maxLength={60} value={fixed} onChange={(e) => setFixed(e.target.value)} aria-describedby={`h-${p}`} />
      </div>
      <div className={styles.field}>
        <label htmlFor={`u-${p}`}>Source link (optional)</label>
        <input id={`u-${p}`} type="url" maxLength={2048} value={source} onChange={(e) => setSource(e.target.value)} />
      </div>
      <div className={styles.field}>
        <label htmlFor={`d-${p}`}>Received on (optional)</label>
        <input id={`d-${p}`} type="date" value={received} onChange={(e) => setReceived(e.target.value)} />
      </div>
      <button type="submit" className={styles.button} disabled={busy}>
        {busy ? "Saving..." : props.submitLabel}
      </button>
      {props.onCancel && (
        <button type="button" className={styles.secondary} onClick={props.onCancel}>
          Cancel
        </button>
      )}
      <p id={`h-${p}`} className={styles.hint}>
        The first and last affected versions are included. &quot;Fixed in&quot; is the first version without the flaw and is used instead of the last affected
        version when both are given. With no version at all, every result shows &quot;Cannot tell&quot;.
      </p>
      {problem && (
        <p role="alert" className={styles.error}>
          {problem}
        </p>
      )}
    </form>
  );
}
