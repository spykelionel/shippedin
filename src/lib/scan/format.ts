import type { ScanReport, Stage } from "./types";

export const MAX_IMAGE_BYTES = 64 * 1024 * 1024;

/** Checked on the page before the file goes to the worker. The scanner checks again. */
export function checkImageSize(size: number): string | null {
  if (size === 0) return "This file is empty.";
  if (size > MAX_IMAGE_BYTES) return `This file is ${formatBytes(size)}. The limit is 64 MB.`;
  return null;
}

export function formatBytes(size: number): string {
  if (size < 1024) return `${size} bytes`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function coverageText(report: ScanReport): string {
  if (report.status !== "ok") return "No components could be read from this image.";
  return `${report.found} of ${report.tracked} tracked components found. Not seen does not mean absent.`;
}

export const STAGE_TEXT: Record<Stage, string> = {
  runtime: "Loading the scanner (about 14 MB, once per visit)",
  reading: "Reading the file on this device",
  hashing: "Computing the SHA-256 fingerprint",
  scanning: "Unpacking and identifying components",
};
