"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { backend } from "@/lib/backend/client";
import { CLOCK_MARK, clocks, describeClock } from "@/lib/clocks";
import { deleteIncident, type Incident, type IncidentUpdate, updateIncident } from "@/lib/db/queries";
import { exposeAdvisory } from "@/lib/exposure";
import { type ExposureData, incidentKey, loadExposureData } from "@/lib/exposure-data";
import { draftNotice, LEGAL, REGULATION_URL } from "@/lib/notice";
import { Legend, ResultBadge } from "../dashboard/dashboard-panel";
import styles from "../ui.module.css";

function message(problem: unknown): string {
  return problem instanceof Error ? problem.message : "Something went wrong. Try again.";
}

// <input type="datetime-local"> works in local time without a zone.
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const fromLocalInput = (value: string) => (value ? new Date(value).toISOString() : null);

// The input shows minutes only: a field the user did not change keeps its exact stored time.
const keepOrParse = (value: string, stored: string | null) => (value === toLocalInput(stored) ? stored : fromLocalInput(value));

// Re-render every 30 seconds so the time left stays current.
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function IncidentPanel() {
  const id = Number(useSearchParams().get("id"));
  const router = useRouter();
  const now = useNow();
  const [data, setData] = useState<ExposureData | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  const reload = useCallback(() => loadExposureData(backend()).then(setData, (p: unknown) => setError(message(p))), []);

  useEffect(() => {
    reload();
  }, [reload]);

  const incident = data?.incidents.find((i) => i.id === id) ?? null;
  const key = incident ? incidentKey(incident) : "";
  const advisory = data?.advisories.find((a) => a.key === key) ?? null;
  const exposure = useMemo(() => (data && advisory ? exposeAdvisory(advisory, data.releases, data.components) : null), [data, advisory]);

  if (!Number.isInteger(id) || id <= 0) return <p className={styles.error}>This link has no incident number.</p>;
  if (error && !data) {
    return (
      <p role="alert" className={styles.error}>
        {error}
      </p>
    );
  }
  if (!data) return <p role="status">Loading incident...</p>;
  if (!incident) {
    return (
      <p className={styles.empty}>
        Incident not found. It may have been deleted. <Link href="/dashboard">Back to the dashboard</Link>.
      </p>
    );
  }

  async function save(update: IncidentUpdate, what: string) {
    setError("");
    setSaved("");
    try {
      await updateIncident(backend(), id, update);
      await reload();
      setSaved(what);
    } catch (problem) {
      setError(message(problem));
    }
  }

  async function remove() {
    if (!window.confirm("Delete this incident? Its times and notes are removed. Decisions stay.")) return;
    try {
      await deleteIncident(backend(), id);
      router.push("/dashboard");
    } catch (problem) {
      setError(message(problem));
    }
  }

  function download() {
    if (!exposure || !incident) return;
    const detail = data!.details.get(key);
    const decisions = data!.decisions.filter((d) => (incident.cve_id ? d.cve_id === incident.cve_id : d.manual_advisory_id === incident.manual_advisory_id));
    const text = draftNotice({
      incident,
      exposure,
      advisoryDetail: { description: detail?.description, source: detail?.source, required_action: detail?.required_action },
      decisions,
    });
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `draft-notice-${(incident.cve_id ?? `advisory-${incident.manual_advisory_id}`).toLowerCase()}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const title = incident.cve_id ?? advisory?.title ?? "Manual advisory";
  const inRange = exposure?.releases.filter((r) => r.result === "in_range") ?? [];

  return (
    <>
      <h1>Incident: {title}</h1>
      {advisory && incident.cve_id && <p>{advisory.title}</p>}
      {!advisory && (
        <p className={styles.notice}>
          This advisory is no longer in the advisory file{data.fileError ? ", or the file did not load" : ""}. The times and notes below are kept.
        </p>
      )}
      <p>
        {incident.closed_at ? <strong>Closed {new Date(incident.closed_at).toLocaleString()}.</strong> : <strong>Open.</strong>} Became aware{" "}
        {new Date(incident.aware_at).toLocaleString()}.
      </p>

      <section aria-labelledby="clocks-heading">
        <h2 id="clocks-heading">Deadlines</h2>
        <ul className={styles.clocks}>
          {clocks(incident, now).map((c) => (
            <li key={c.label}>
              <span aria-hidden="true">{CLOCK_MARK[c.state]} </span>
              <strong>{c.label}</strong> within {c.hours} hours: due {c.due.toLocaleString()}. <strong>{describeClock(c)}</strong>
              {c.sentAt && <>, {c.sentAt.toLocaleString()}</>}.
            </li>
          ))}
        </ul>
        <p className={styles.hint}>
          Counted from the moment you became aware, as in Article 14 of the <a href={REGULATION_URL} rel="noopener noreferrer" target="_blank">Cyber Resilience Act, Regulation (EU) 2024/2847</a>.
          ShippedIn does not send these reports.
        </p>
        <div className={styles.actions}>
          {!incident.warning_sent_at && (
            <button type="button" className={styles.secondary} onClick={() => save({ warning_sent_at: new Date().toISOString() }, "Early warning marked as sent.")}>
              Mark early warning sent now
            </button>
          )}
          {!incident.notification_sent_at && (
            <button
              type="button"
              className={styles.secondary}
              onClick={() => save({ notification_sent_at: new Date().toISOString() }, "Notification marked as sent.")}
            >
              Mark notification sent now
            </button>
          )}
          {incident.closed_at ? (
            <button type="button" className={styles.secondary} onClick={() => save({ closed_at: null }, "Incident reopened.")}>
              Reopen incident
            </button>
          ) : (
            <button type="button" className={styles.secondary} onClick={() => save({ closed_at: new Date().toISOString() }, "Incident closed.")}>
              Close incident
            </button>
          )}
        </div>
      </section>

      {saved && (
        <p role="status" className={styles.status}>
          {saved}
        </p>
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}

      <section aria-labelledby="draft-heading">
        <h2 id="draft-heading">Draft notice</h2>
        <p className={styles.notice}>{LEGAL}</p>
        <p>The draft lists the advisory, the shipped versions in range with their evidence and units, the deadlines, your decisions and your notes.</p>
        <button type="button" className={styles.button} onClick={download} disabled={!exposure}>
          Download draft notice
        </button>
        {!exposure && <p className={styles.hint}>The draft needs the advisory, which did not load.</p>}
      </section>

      {exposure && (
        <section aria-labelledby="versions-heading">
          <h2 id="versions-heading">Shipped versions in range</h2>
          {inRange.length === 0 ? (
            <p className={styles.empty}>No shipped version is in range. Other versions are listed on the dashboard.</p>
          ) : (
            <ul>
              {inRange.map((r) => (
                <li key={r.release.id}>
                  <ResultBadge result={r.result} /> {r.release.product_name} {r.release.version}: {r.found?.name} {r.found?.version} at <code>{r.found?.file_path}</code>,{" "}
                  {r.release.units_sold === null ? "units not recorded" : `${r.release.units_sold} units`}
                </li>
              ))}
            </ul>
          )}
          <p>
            <Link href={`/dashboard#${key.replace(/[^a-zA-Z0-9-]/g, "-")}`}>All versions and decisions for this advisory</Link>
          </p>
          <Legend />
        </section>
      )}

      <TimesForm
        key={[incident.aware_at, incident.warning_sent_at, incident.notification_sent_at, incident.notes].join("|")}
        incident={incident} onSave={(u) => save(u, "Times and notes saved.")} />

      <p>
        <button type="button" className={styles.link} onClick={remove}>
          Delete incident
        </button>
      </p>
    </>
  );
}

function TimesForm({ incident, onSave }: { incident: Incident; onSave: (u: IncidentUpdate) => Promise<void> }) {
  const [aware, setAware] = useState(toLocalInput(incident.aware_at));
  const [warning, setWarning] = useState(toLocalInput(incident.warning_sent_at));
  const [notification, setNotification] = useState(toLocalInput(incident.notification_sent_at));
  const [notes, setNotes] = useState(incident.notes ?? "");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!aware) return;
    setBusy(true);
    await onSave({
      aware_at: keepOrParse(aware, incident.aware_at)!,
      warning_sent_at: keepOrParse(warning, incident.warning_sent_at),
      notification_sent_at: keepOrParse(notification, incident.notification_sent_at),
      notes: notes.trim() || null,
    });
    setBusy(false);
  }

  return (
    <section aria-labelledby="times-heading">
      <h2 id="times-heading">Times and notes</h2>
      <p className={styles.hint}>Correct a time if you became aware or sent a report earlier than recorded. Times are in your local time zone.</p>
      <form className={styles.form} onSubmit={submit}>
        <div className={styles.field}>
          <label htmlFor="aware">Became aware</label>
          <input id="aware" type="datetime-local" required value={aware} onChange={(e) => setAware(e.target.value)} />
        </div>
        <div className={styles.field}>
          <label htmlFor="warning">Early warning sent</label>
          <input id="warning" type="datetime-local" value={warning} onChange={(e) => setWarning(e.target.value)} />
        </div>
        <div className={styles.field}>
          <label htmlFor="notification">Notification sent</label>
          <input id="notification" type="datetime-local" value={notification} onChange={(e) => setNotification(e.target.value)} />
        </div>
        <div className={styles.field}>
          <label htmlFor="notes">Notes</label>
          <textarea id="notes" rows={5} maxLength={5000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <button type="submit" className={styles.button} disabled={busy}>
          {busy ? "Saving..." : "Save times and notes"}
        </button>
      </form>
    </section>
  );
}
