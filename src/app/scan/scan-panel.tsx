"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { checkImageSize, coverageText, formatBytes, STAGE_TEXT } from "@/lib/scan/format";
import type { ImageFacts, ScanReport, Stage, WorkerMessage } from "@/lib/scan/types";
import styles from "../ui.module.css";
import { SaveScan } from "./save-scan";

type Runtime = "loading" | "ready" | "failed";
type Outcome = { report: ScanReport; image: ImageFacts; scanMs: number };

function startWorker(): Worker {
  return new Worker(new URL("../../workers/scan.worker.ts", import.meta.url), { type: "module" });
}

export function ScanPanel() {
  const worker = useRef<Worker | null>(null);
  const [runtime, setRuntime] = useState<Runtime>("loading");
  const [runtimeNote, setRuntimeNote] = useState("");
  const [stage, setStage] = useState<Stage | null>("runtime");
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [error, setError] = useState<string | null>(null);

  const connect = useCallback(() => {
    const next = startWorker();
    next.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const message = event.data;
      if (message.type === "progress") setStage(message.stage);
      else if (message.type === "ready") {
        setRuntime("ready");
        setRuntimeNote(`Scanner ready: Pyodide ${message.pyodideVersion}, loaded in ${(message.loadMs / 1000).toFixed(1)} s.`);
        setStage(null);
      } else if (message.type === "result") {
        setOutcome({ report: message.report, image: message.image, scanMs: message.scanMs });
        setBusy(false);
        setStage(null);
      } else if (message.type === "error") {
        setError(message.message);
        setBusy(false);
        setStage(null);
        setRuntime((current) => (current === "loading" ? "failed" : current));
      }
    };
    next.onerror = () => {
      setError("The scanner stopped unexpectedly. Reload the page to try again.");
      setRuntime("failed");
      setBusy(false);
      setStage(null);
    };
    next.postMessage({ type: "load" });
    worker.current = next;
  }, []);

  // The large Pyodide download starts only when this page is opened.
  useEffect(() => {
    connect();
    return () => worker.current?.terminate();
  }, [connect]);

  function onPick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !worker.current) return;
    setOutcome(null);
    setError(null);
    const tooBig = checkImageSize(file.size);
    if (tooBig) {
      setError(tooBig);
      return;
    }
    setBusy(true);
    worker.current.postMessage({ type: "scan", file });
  }

  function onCancel() {
    worker.current?.terminate();
    setBusy(false);
    setStage(null);
    setError("Scan cancelled.");
    setRuntime("loading");
    connect();
  }

  return (
    <section className={styles.panel} aria-labelledby="pick-heading">
      <h2 id="pick-heading">Pick a firmware image</h2>
      <p className={styles.privacy}>
        <strong>Your firmware stays on this device.</strong> It is read and scanned in this browser tab and is never
        uploaded.
      </p>
      <p className={styles.hint}>Supported: Linux firmware with a SquashFS file system, up to 64 MB, not encrypted.</p>

      <div className={styles.picker}>
        <label className={styles.button} aria-disabled={busy || runtime === "failed"}>
          Choose image file
          <input
            type="file"
            className={styles.fileInput}
            onChange={onPick}
            disabled={busy || runtime === "failed"}
          />
        </label>
        {busy && (
          <button type="button" className={styles.secondary} onClick={onCancel}>
            Cancel scan
          </button>
        )}
      </div>

      <div role="status" aria-live="polite" className={styles.status}>
        {stage && <p>{STAGE_TEXT[stage]}...</p>}
        {!stage && runtime === "ready" && !busy && <p>{runtimeNote}</p>}
        {runtime === "loading" && stage === "runtime" && busy && <p>Your scan starts when the scanner has loaded.</p>}
      </div>

      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}

      {outcome ? <Results outcome={outcome} /> : !busy && !error && <p className={styles.empty}>No image scanned yet.</p>}
    </section>
  );
}

function Results({ outcome }: { outcome: Outcome }) {
  const { report, image, scanMs } = outcome;
  return (
    <section aria-labelledby="results-heading" className={styles.results}>
      <h2 id="results-heading">Components in {image.name}</h2>
      <dl className={styles.facts}>
        <dt>Size</dt>
        <dd>{formatBytes(image.size)}</dd>
        <dt>SHA-256</dt>
        <dd>
          <code className={styles.hash}>{image.sha256}</code>
        </dd>
        <dt>Scanner</dt>
        <dd>
          version {report.scanner_version}, scan took {(scanMs / 1000).toFixed(2)} s
        </dd>
      </dl>

      {report.status === "unsupported" ? (
        <p role="alert" className={styles.error}>
          <strong>Unsupported image.</strong> {report.reason}. ShippedIn reads Linux firmware with a SquashFS file
          system that is not encrypted.
        </p>
      ) : (
        <>
          <p className={styles.coverage}>{coverageText(report)}</p>
          <Suspense fallback={null}>
            <SaveScan report={report} image={image} />
          </Suspense>
          <div className={styles.tableWrap}>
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
                {report.components.map((c) => (
                  <tr key={c.name}>
                    <td>
                      <span className={styles.found}>
                        <span aria-hidden="true">■ </span>Found
                      </span>
                    </td>
                    <th scope="row">{c.name}</th>
                    <td>{c.version}</td>
                    <td>
                      <code>{c.path}</code>
                    </td>
                    <td>
                      <code>{c.evidence}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3>Not seen</h3>
          <p>
            These tracked components were not found. That does not mean they are absent: they may be present in a form
            the scanner does not recognise.
          </p>
          <ul className={styles.notSeen}>
            {report.not_seen.map((c) => (
              <li key={c.name}>
                <span aria-hidden="true">□ </span>
                {c.name}: Not seen
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
