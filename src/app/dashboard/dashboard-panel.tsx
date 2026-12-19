"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { isStale } from "@/lib/advisories";
import { backend } from "@/lib/backend/client";
import { clocks, CLOCK_MARK, describeClock } from "@/lib/clocks";
import { type AdvisoryRef, type Decision, recordDecision, startIncident } from "@/lib/db/queries";
import { type AdvisoryExposure, exposeAll, type ReleaseExposure, RESULT_LABEL, RESULT_MARK, type Result } from "@/lib/exposure";
import { type ExposureData, incidentKey, loadExposureData } from "@/lib/exposure-data";
import styles from "../ui.module.css";

function message(problem: unknown): string {
  return problem instanceof Error ? problem.message : "Something went wrong. Try again.";
}

const number = new Intl.NumberFormat("en");

export function refOf(e: AdvisoryExposure): AdvisoryRef {
  return e.advisory.cve_id ? { cve_id: e.advisory.cve_id } : { manual_advisory_id: e.advisory.manual_id! };
}

export function ResultBadge({ result }: { result: Result }) {
  return (
    <span className={`${styles.result} ${styles[result]}`}>
      <span aria-hidden="true">{RESULT_MARK[result]} </span>
      {RESULT_LABEL[result]}
    </span>
  );
}

export function Legend() {
  return (
    <details className={styles.details}>
      <summary>What the results mean</summary>
      <dl className={styles.facts}>
        <dt>
          <ResultBadge result="in_range" />
        </dt>
        <dd>The component was found and its version falls in the official range. A vendor may have patched it without changing the version number.</dd>
        <dt>
          <ResultBadge result="outside_range" />
        </dt>
        <dd>The component was found and its version falls outside the official range.</dd>
        <dt>
          <ResultBadge result="not_seen" />
        </dt>
        <dd>The scan looked for the component and did not find it. It may still be present.</dd>
        <dt>
          <ResultBadge result="cannot_tell" />
        </dt>
        <dd>The version has not been scanned, the scan did not look for the component, or the official record has no readable range.</dd>
      </dl>
    </details>
  );
}

export function DashboardPanel() {
  const [data, setData] = useState<ExposureData | null>(null);
  const [error, setError] = useState("");
  const [showAll, setShowAll] = useState(false);

  const reload = useCallback(
    () =>
      loadExposureData(backend()).then(
        (d) => {
          setData(d);
          setError("");
        },
        (p: unknown) => setError(message(p)),
      ),
    [],
  );

  useEffect(() => {
    reload();
  }, [reload]);

  const exposures = useMemo(() => (data ? exposeAll(data.advisories, data.releases, data.components) : []), [data]);

  if (error && !data) {
    return (
      <p role="alert" className={styles.error}>
        {error}
      </p>
    );
  }
  if (!data) return <p role="status">Loading your shipped versions and the advisory file...</p>;

  const reaching = exposures.filter((e) => e.counts.in_range > 0);
  const unclear = exposures.filter((e) => e.counts.in_range === 0 && e.counts.cannot_tell > 0);
  const rest = exposures.filter((e) => e.counts.in_range === 0 && e.counts.cannot_tell === 0);

  // One version counts once, however many advisories reach it.
  const inRange = new Map<number, ReleaseExposure>();
  for (const e of reaching) for (const r of e.releases) if (r.result === "in_range") inRange.set(r.release.id, r);
  const units = [...inRange.values()].reduce((sum, r) => sum + (r.release.units_sold ?? 0), 0);
  const noUnits = [...inRange.values()].filter((r) => r.release.units_sold === null).length;
  const scanned = data.releases.filter((r) => r.tracked_components !== null).length;
  const openIncidents = data.incidents.filter((i) => !i.closed_at);

  return (
    <>
      <section aria-labelledby="answer-heading" className={styles.answer}>
        <h2 id="answer-heading" className="sr-only">
          Answer
        </h2>
        {data.releases.length === 0 ? (
          <p className={styles.empty}>
            No shipped versions yet. <Link href="/products">Add a product and its versions</Link>, then scan their firmware.
          </p>
        ) : (
          <>
            <p className={styles.big}>
              <span aria-hidden="true">{inRange.size > 0 ? "▲ " : "○ "}</span>
              {inRange.size === 0
                ? "No shipped version is in the affected range of a listed advisory."
                : `${inRange.size} shipped ${inRange.size === 1 ? "version is" : "versions are"} in the affected range, ${number.format(units)} units sold${noUnits ? ` (units not recorded for ${noUnits})` : ""}.`}
            </p>
            {reaching.length > 0 && (
              <ul>
                {reaching.map((e) => (
                  <li key={e.advisory.key}>
                    <a href={`#${anchor(e)}`}>{e.advisory.cve_id ?? e.advisory.title}</a> ({e.advisory.component}):{" "}
                    {e.counts.in_range} {e.counts.in_range === 1 ? "version" : "versions"}, {number.format(e.unitsInRange)} units
                  </li>
                ))}
              </ul>
            )}
            <p className={styles.hint}>
              {scanned} of {data.releases.length} shipped versions have a saved scan. Versions without one show &quot;Cannot tell&quot;.
            </p>
          </>
        )}
      </section>

      <FileStatus data={data} />
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}

      {openIncidents.length > 0 && (
        <section aria-labelledby="incidents-heading">
          <h2 id="incidents-heading">Open incidents</h2>
          <ul>
            {openIncidents.map((i) => {
              const key = incidentKey(i);
              const advisory = data.advisories.find((a) => a.key === key);
              return (
                <li key={i.id}>
                  <Link href={`/incident?id=${i.id}`}>{i.cve_id ?? advisory?.title ?? "Manual advisory"}</Link>:{" "}
                  {clocks(i).map((c) => (
                    <span key={c.label} className={styles.clock}>
                      <span aria-hidden="true">{CLOCK_MARK[c.state]} </span>
                      {c.label} {describeClock(c).toLowerCase()}
                    </span>
                  ))}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <Legend />

      {data.advisories.length === 0 ? (
        <p className={styles.empty}>
          No advisories to check yet. {data.file ? "" : "The advisory file did not load. "}
          <Link href="/advisories">Enter one from a supplier</Link>.
        </p>
      ) : (
        <>
          {reaching.length > 0 && <h2>In range</h2>}
          {reaching.map((e) => (
            <AdvisoryCard key={e.advisory.key} exposure={e} data={data} reload={reload} />
          ))}
          {unclear.length > 0 && <h2>Cannot tell yet</h2>}
          {unclear.map((e) => (
            <AdvisoryCard key={e.advisory.key} exposure={e} data={data} reload={reload} />
          ))}
          {rest.length > 0 && (
            <section aria-labelledby="rest-heading">
              <h2 id="rest-heading">No version in range</h2>
              <p className={styles.hint}>
                {rest.length} {rest.length === 1 ? "advisory reaches" : "advisories reach"} none of your scanned versions: the component is outside the range or not seen.
              </p>
              <button type="button" className={styles.secondary} aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
                {showAll ? "Hide them" : "Show them"}
              </button>
              {showAll && rest.map((e) => <AdvisoryCard key={e.advisory.key} exposure={e} data={data} reload={reload} />)}
            </section>
          )}
        </>
      )}
      <p>
        <Link href="/advisories">Advisories you entered</Link>
      </p>
    </>
  );
}

function FileStatus({ data }: { data: ExposureData }) {
  if (!data.file) {
    return (
      <p role="alert" className={styles.error}>
        {data.fileError} Advisories you entered yourself are still checked below.
      </p>
    );
  }
  const date = data.file.generated_at ? new Date(data.file.generated_at) : null;
  return (
    <>
      <p className={styles.hint}>
        Advisory file built {date ? date.toLocaleString() : "at an unknown time"} from CISA catalogue {data.file.catalog_version || "(version unknown)"}:{" "}
        {data.file.advisories.length} exploited vulnerabilities in {data.file.components.join(", ")}. Refreshed daily by a scheduled job.
      </p>
      {isStale(data.file) && (
        <p role="alert" className={styles.notice}>
          <span aria-hidden="true">! </span>The advisory file is more than two days old. New advisories may be missing.
        </p>
      )}
    </>
  );
}

const anchor = (e: AdvisoryExposure) => e.advisory.key.replace(/[^a-zA-Z0-9-]/g, "-");

function coverage(release: ReleaseExposure["release"], data: ExposureData): string {
  if (release.tracked_components === null) return "Not scanned";
  const found = data.components.filter((c) => c.release_id === release.id).length;
  return `${found} of ${release.tracked_components.length} tracked components found`;
}

function latestDecision(data: ExposureData, e: AdvisoryExposure, releaseId: number): Decision | undefined {
  return data.decisions.find(
    (d) => d.release_id === releaseId && (e.advisory.cve_id ? d.cve_id === e.advisory.cve_id : d.manual_advisory_id === e.advisory.manual_id),
  );
}

function AdvisoryCard({ exposure: e, data, reload }: { exposure: AdvisoryExposure; data: ExposureData; reload: () => Promise<void> }) {
  const router = useRouter();
  const [deciding, setDeciding] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const detail = data.details.get(e.advisory.key);
  const incident = data.incidents.find((i) => incidentKey(i) === e.advisory.key && !i.closed_at);
  const id = anchor(e);

  async function start() {
    setBusy(true);
    setError("");
    try {
      const created = await startIncident(backend(), refOf(e), new Date().toISOString());
      router.push(`/incident?id=${created.id}`);
    } catch (problem) {
      setError(message(problem));
      setBusy(false);
    }
  }

  return (
    <section id={id} aria-labelledby={`${id}-h`} className={styles.card}>
      <h3 id={`${id}-h`}>
        {e.advisory.cve_id ? `${e.advisory.cve_id}: ` : "Entered by you: "}
        {e.advisory.title}
      </h3>
      <p>
        Component: <strong>{e.advisory.component}</strong>
        {detail?.date_added && <>. Listed {detail.date_added}</>}
        {detail?.known_ransomware === "Known" && <>. Used in ransomware campaigns</>}
        {detail?.sourceUrl && (
          <>
            {". "}
            <a href={detail.sourceUrl} rel="noopener noreferrer" target="_blank">
              {e.advisory.cve_id ? "CVE record" : "Source"}
            </a>
          </>
        )}
      </p>
      {detail?.description && <p className={styles.hint}>{detail.description}</p>}
      {e.advisory.blocks.length === 0 && <p className={styles.notice}>The official record has no readable version range, so found versions show &quot;Cannot tell&quot;.</p>}

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <caption>
            {e.counts.in_range} in range, {e.counts.outside_range} outside, {e.counts.not_seen} not seen, {e.counts.cannot_tell} cannot tell. {number.format(e.unitsInRange)} units in range.
          </caption>
          <thead>
            <tr>
              <th scope="col">Shipped version</th>
              <th scope="col">Result</th>
              <th scope="col">Evidence</th>
              <th scope="col">Units</th>
              <th scope="col">Decision</th>
            </tr>
          </thead>
          <tbody>
            {e.releases.map((r) => {
              const decision = latestDecision(data, e, r.release.id);
              return (
                <tr key={r.release.id}>
                  <th scope="row">
                    <Link href={`/product?id=${r.release.product_id}`}>{r.release.product_name}</Link> {r.release.version}
                  </th>
                  <td>
                    <ResultBadge result={r.result} />
                    <br />
                    <span className={styles.hint}>{r.why}</span>
                  </td>
                  <td>
                    {r.found ? (
                      <>
                        {r.found.name} {r.found.version}
                        <br />
                        <code>{r.found.file_path}</code>
                        <br />
                        <span className={styles.hint}>
                          Proving text: <code>{r.found.evidence}</code>
                        </span>
                      </>
                    ) : (
                      "-"
                    )}
                    <br />
                    <span className={styles.coverage}>{coverage(r.release, data)}</span>
                  </td>
                  <td>{r.release.units_sold === null ? "Not recorded" : number.format(r.release.units_sold)}</td>
                  <td>
                    {decision && (
                      <p>
                        <strong>{decision.decision}</strong>: {decision.reason}
                        <br />
                        <span className={styles.hint}>By you, {new Date(decision.decided_at).toLocaleString()}</span>
                      </p>
                    )}
                    {deciding === r.release.id ? (
                      <DecisionForm
                        label={`${r.release.product_name} ${r.release.version}`}
                        onCancel={() => setDeciding(null)}
                        onSubmit={async (decision, reason) => {
                          try {
                            await recordDecision(backend(), refOf(e), { release_id: r.release.id, result: r.result, decision, reason });
                            setDeciding(null);
                            await reload();
                            return true;
                          } catch (problem) {
                            setError(message(problem));
                            return false;
                          }
                        }}
                      />
                    ) : (
                      <button type="button" className={styles.link} onClick={() => setDeciding(r.release.id)}>
                        {decision ? "Record a new decision" : "Record decision"}
                        <span className="sr-only">
                          {" "}
                          for {r.release.product_name} {r.release.version}
                        </span>
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <p>
        {incident ? (
          <Link href={`/incident?id=${incident.id}`}>Open incident, started {new Date(incident.aware_at).toLocaleString()}</Link>
        ) : (
          <button type="button" className={styles.secondary} disabled={busy} onClick={start}>
            {busy ? "Starting..." : "Start incident"}
            <span className="sr-only"> for {e.advisory.cve_id ?? e.advisory.title}</span>
          </button>
        )}{" "}
        {!incident && <span className={styles.hint}>Records now as the moment you became aware and starts the 24 and 72 hour clocks.</span>}
      </p>
    </section>
  );
}

const DECISIONS = ["Fix in an update", "Mitigate", "Investigate", "No action: component not used", "No action: patched by vendor", "No action: end of support"];

function DecisionForm(props: { label: string; onSubmit: (decision: string, reason: string) => Promise<boolean>; onCancel: () => void }) {
  const [decision, setDecision] = useState(DECISIONS[0]);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const id = props.label.replace(/[^a-zA-Z0-9]/g, "-");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!decision.trim() || !reason.trim()) return;
    setBusy(true);
    await props.onSubmit(decision.trim(), reason.trim());
    setBusy(false);
  }

  return (
    <form className={styles.form} onSubmit={submit} aria-label={`Decision for ${props.label}`}>
      <div className={styles.field}>
        <label htmlFor={`d-${id}`}>Decision</label>
        <input id={`d-${id}`} list={`dl-${id}`} required maxLength={60} value={decision} onChange={(e) => setDecision(e.target.value)} />
        <datalist id={`dl-${id}`}>
          {DECISIONS.map((d) => (
            <option key={d} value={d} />
          ))}
        </datalist>
      </div>
      <div className={styles.field}>
        <label htmlFor={`r-${id}`}>Why</label>
        <textarea id={`r-${id}`} required maxLength={2000} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <button type="submit" className={styles.button} disabled={busy}>
        {busy ? "Saving..." : "Save decision"}
      </button>
      <button type="button" className={styles.secondary} onClick={props.onCancel}>
        Cancel
      </button>
    </form>
  );
}
