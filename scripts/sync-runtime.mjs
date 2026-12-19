// Copies the self-hosted scan runtime into public/ before dev and build:
// - Pyodide core files from the pinned npm package into public/pyodide/
// - scanner/scanner.py into public/scanner/
// The PySquashfsImage wheel is committed in public/wheels/ unmodified (LGPL).
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pyodideDir = join(root, "node_modules", "pyodide");
const { version } = JSON.parse(readFileSync(join(pyodideDir, "package.json"), "utf8"));

const pyodideFiles = ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"];
mkdirSync(join(root, "public", "pyodide"), { recursive: true });
for (const name of pyodideFiles) {
  copyFileSync(join(pyodideDir, name), join(root, "public", "pyodide", name));
}

mkdirSync(join(root, "public", "scanner"), { recursive: true });
copyFileSync(join(root, "scanner", "scanner.py"), join(root, "public", "scanner", "scanner.py"));

console.log(`sync-runtime: Pyodide ${version} and scanner.py copied to public/`);
