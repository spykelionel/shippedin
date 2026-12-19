// Runs the real scanner inside Pyodide under Node, with the same start-up code the browser worker uses.
// Set SHIPPEDIN_TEST_IMAGE to a public firmware image to also scan a real file.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadPyodide, type PyodideAPI } from "pyodide";
import { beforeAll, describe, expect, it } from "vitest";
import { installScanner, runScan, WHEEL } from "./boot";

const root = join(__dirname, "..", "..", "..");
const scannerVersion = readFileSync(join(root, "scanner", "scanner.py"), "utf8").match(/^VERSION = "([^"]+)"/m)![1];
let py: PyodideAPI;

beforeAll(async () => {
  py = await loadPyodide({ indexURL: join(root, "node_modules", "pyodide") + "/" });
  await installScanner(
    py,
    readFileSync(join(root, "public", "wheels", WHEEL)),
    readFileSync(join(root, "scanner", "scanner.py")),
  );
});

describe("scanner in Pyodide", () => {
  it("reports unsupported for random bytes instead of failing", () => {
    const report = runScan(py, new TextEncoder().encode("random bytes, not firmware"));
    expect(report.status).toBe("unsupported");
    expect(report.scanner_version).toBe(scannerVersion);
  });

  it("reports unsupported for a truncated SquashFS header", () => {
    const bytes = new Uint8Array(600).fill(0xff);
    bytes.set(new TextEncoder().encode("hsqs"), 0);
    expect(runScan(py, bytes).status).toBe("unsupported");
  });

  const image = process.env.SHIPPEDIN_TEST_IMAGE;
  it.skipIf(!image || !existsSync(image))("scans a real image and lists not seen components", () => {
    const report = runScan(py, readFileSync(image!));
    expect(report.status).toBe("ok");
    if (report.status !== "ok") return;
    expect(report.found + report.not_seen.length).toBe(report.tracked);
    for (const c of report.components) {
      expect(c.version && c.path && c.evidence).toBeTruthy();
    }
    console.log(report.components.map((c) => `${c.name} ${c.version}`).join(", "));
  });
});
