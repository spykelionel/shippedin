// Shapes returned by scanner.scan() in scanner/scanner.py, and the messages the scan worker sends.

export type FoundComponent = {
  name: string;
  result: "found";
  version: string;
  path: string;
  evidence: string;
};

export type NotSeenComponent = { name: string; result: "not_seen" };

export type ScanReport =
  | {
      status: "ok";
      scanner_version: string;
      tracked: number;
      found: number;
      components: FoundComponent[];
      not_seen: NotSeenComponent[];
    }
  | { status: "unsupported"; reason: string; scanner_version: string };

export type ImageFacts = { name: string; size: number; sha256: string };

export type WorkerRequest = { type: "load" } | { type: "scan"; file: File };

export type Stage = "runtime" | "reading" | "hashing" | "scanning";

export type WorkerMessage =
  | { type: "ready"; pyodideVersion: string; loadMs: number }
  | { type: "progress"; stage: Stage }
  | { type: "result"; report: ScanReport; image: ImageFacts; scanMs: number }
  | { type: "error"; message: string };
