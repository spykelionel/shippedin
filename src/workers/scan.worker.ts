/// <reference lib="webworker" />
// Scan worker: loads the self-hosted Pyodide, runs scanner.scan() on the picked file.
// The file is read here, on this device. Nothing in this worker sends it anywhere.
import type { PyodideAPI } from "pyodide";
import { installScanner, runScan, WHEEL } from "../lib/scan/boot";
import { MAX_IMAGE_BYTES, toHex } from "../lib/scan/format";
import type { WorkerMessage, WorkerRequest } from "../lib/scan/types";

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = (message: WorkerMessage) => scope.postMessage(message);

let runtime: Promise<PyodideAPI> | null = null;

async function fetchBytes(path: string): Promise<Uint8Array> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
}

function loadRuntime(): Promise<PyodideAPI> {
  runtime ??= (async () => {
    post({ type: "progress", stage: "runtime" });
    const started = performance.now();
    // Served from our own origin (public/pyodide). Not bundled.
    const pyodideUrl = "/pyodide/pyodide.mjs";
    const { loadPyodide } = (await import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ pyodideUrl
    )) as typeof import("pyodide");
    const py = await loadPyodide({ indexURL: "/pyodide/" });
    const [wheel, source] = await Promise.all([fetchBytes(`/wheels/${WHEEL}`), fetchBytes("/scanner/scanner.py")]);
    await installScanner(py, wheel, source);
    post({ type: "ready", pyodideVersion: py.version, loadMs: Math.round(performance.now() - started) });
    return py;
  })();
  runtime.catch(() => (runtime = null));
  return runtime;
}

async function scan(file: File) {
  if (file.size > MAX_IMAGE_BYTES) throw new Error("This file is larger than the 64 MB limit.");
  const py = await loadRuntime();
  post({ type: "progress", stage: "reading" });
  const buffer = await file.arrayBuffer();
  post({ type: "progress", stage: "hashing" });
  const sha256 = toHex(await crypto.subtle.digest("SHA-256", buffer));
  post({ type: "progress", stage: "scanning" });
  const started = performance.now();
  const report = runScan(py, new Uint8Array(buffer));
  post({
    type: "result",
    report,
    image: { name: file.name, size: file.size, sha256 },
    scanMs: Math.round(performance.now() - started),
  });
}

scope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  try {
    if (event.data.type === "load") await loadRuntime();
    else if (event.data.type === "scan") await scan(event.data.file);
  } catch (problem) {
    post({ type: "error", message: problem instanceof Error ? problem.message : String(problem) });
  }
};
