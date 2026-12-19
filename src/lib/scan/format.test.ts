import { describe, expect, it } from "vitest";
import { checkImageSize, coverageText, formatBytes, MAX_IMAGE_BYTES, toHex } from "./format";

describe("checkImageSize", () => {
  it("refuses empty and oversized files", () => {
    expect(checkImageSize(0)).toMatch(/empty/);
    expect(checkImageSize(MAX_IMAGE_BYTES + 1)).toMatch(/64 MB/);
  });
  it("accepts a file at the limit", () => {
    expect(checkImageSize(MAX_IMAGE_BYTES)).toBeNull();
  });
});

describe("formatBytes", () => {
  it("uses bytes, KB and MB", () => {
    expect(formatBytes(512)).toBe("512 bytes");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(6_422_853)).toBe("6.1 MB");
  });
});

describe("toHex", () => {
  it("pads each byte to two digits", () => {
    expect(toHex(new Uint8Array([0, 15, 255]).buffer)).toBe("000fff");
  });
});

describe("coverageText", () => {
  it("states coverage and that not seen is not absent", () => {
    const text = coverageText({
      status: "ok",
      scanner_version: "0.2.0",
      tracked: 24,
      found: 8,
      components: [],
      not_seen: [],
    });
    expect(text).toBe("8 of 24 tracked components found. Not seen does not mean absent.");
  });
  it("never uses forbidden result words", () => {
    const text = coverageText({ status: "unsupported", reason: "x", scanner_version: "0.2.0" });
    expect(text).not.toMatch(/safe|secure|not vulnerable/i);
  });
});
