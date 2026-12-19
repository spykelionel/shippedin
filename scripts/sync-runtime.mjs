// Copies the self-hosted scan runtime into public/ before dev and build:
// - Pyodide core files from the pinned npm package into public/pyodide/
// - scanner/scanner.py into public/scanner/
// - a placeholder amplify_outputs.json when no Gen 2 backend has written one
// The PySquashfsImage wheel is committed in public/wheels/ unmodified (LGPL).
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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

// amplify_outputs.json is written by `npx ampx sandbox` locally and `npx ampx pipeline-deploy` on Amplify
// Hosting. Without a backend yet, write a placeholder so the app still builds: sign-in then shows as not set up.
const outputsPath = join(root, "amplify_outputs.json");
if (!existsSync(outputsPath)) {
  writeFileSync(outputsPath, JSON.stringify({ shippedin_placeholder: true }, null, 2) + "\n");
  console.log("sync-runtime: no amplify_outputs.json, wrote a placeholder (sign-in not set up on this build)");
}
