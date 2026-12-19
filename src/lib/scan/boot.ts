import type { PyodideAPI } from "pyodide";
import type { ScanReport } from "./types";

export const WHEEL = "PySquashfsImage-0.9.0-py2.py3-none-any.whl";

/**
 * Installs the PySquashfsImage wheel and scanner.py into Pyodide's in-memory file system.
 * Shared by the browser worker (fetch) and the Node tests (read from disk).
 * The wheel is unpacked with zipfile, so micropip and any network access are not needed.
 */
export async function installScanner(py: PyodideAPI, wheel: Uint8Array, scannerSource: Uint8Array) {
  py.FS.mkdirTree("/lib/shippedin");
  py.FS.writeFile(`/tmp/${WHEEL}`, wheel);
  py.FS.writeFile("/lib/shippedin/scanner.py", scannerSource);
  py.runPython(`
import sys, zipfile
zipfile.ZipFile("/tmp/${WHEEL}").extractall("/lib/shippedin")
if "/lib/shippedin" not in sys.path:
    sys.path.insert(0, "/lib/shippedin")
import scanner
`);
}

/** Runs scanner.scan() on the image bytes and returns its report. */
export function runScan(py: PyodideAPI, image: Uint8Array): ScanReport {
  // A plain Uint8Array view: Pyodide rejects subclasses such as Node's Buffer. No copy is made.
  py.globals.set("shippedin_image", new Uint8Array(image.buffer, image.byteOffset, image.byteLength));
  try {
    const json = py.runPython(`
import json, scanner
json.dumps(scanner.scan(shippedin_image.to_py()))
`) as string;
    return JSON.parse(json) as ScanReport;
  } finally {
    py.globals.delete("shippedin_image");
  }
}
