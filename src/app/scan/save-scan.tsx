"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { backend } from "@/lib/backend/client";
import { useSession } from "@/lib/backend/use-session";
import { listAllReleases, saveScan, type Release } from "@/lib/db/queries";
import type { ImageFacts, ScanReport } from "@/lib/scan/types";
import styles from "../ui.module.css";

type Choice = Release & { products: { name: string } | null };

// Saves a finished scan onto one of the user's shipped versions. Only the component list, the
// image's name, SHA-256 and size, and the scanner version are sent. The firmware never is.
export function SaveScan({ report, image }: { report: ScanReport; image: ImageFacts }) {
  const session = useSession();
  if (session.kind === "no-backend" || session.kind === "checking") return null;
  if (session.kind === "signed-out") {
    return (
      <p className={styles.notice}>
        <Link href="/account">Sign in</Link> to save this result to a shipped version.
      </p>
    );
  }
  return <SaveForm report={report} image={image} />;
}

function SaveForm({ report, image }: { report: ScanReport; image: ImageFacts }) {
  const wanted = useSearchParams().get("release");
  const [choices, setChoices] = useState<Choice[] | null>(null);
  const [releaseId, setReleaseId] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "saving" } | { kind: "saved"; choice: Choice } | { kind: "error"; text: string }>({ kind: "idle" });

  useEffect(() => {
    listAllReleases(backend()).then(
      (all) => {
        setChoices(all);
        const match = all.find((r) => String(r.id) === wanted);
        setReleaseId(String((match ?? all[0])?.id ?? ""));
      },
      (p: unknown) => setState({ kind: "error", text: p instanceof Error ? p.message : "Could not load your shipped versions." }),
    );
  }, [wanted]);

  if (choices === null) return state.kind === "error" ? <p role="alert" className={styles.error}>{state.text}</p> : <p role="status">Loading your shipped versions...</p>;
  if (choices.length === 0) {
    return (
      <p className={styles.notice}>
        To save this result, first <Link href="/products">add a product and a shipped version</Link>, then scan again.
      </p>
    );
  }

  const chosen = choices.find((c) => String(c.id) === releaseId);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!chosen) return;
    if (chosen.scanned_at && !window.confirm(`Version ${chosen.version} already has a saved scan. Replace it?`)) return;
    setState({ kind: "saving" });
    try {
      await saveScan(backend(), chosen.id, report, image);
      setState({ kind: "saved", choice: chosen });
      setChoices((all) => all && all.map((c) => (c.id === chosen.id ? { ...c, scanned_at: new Date().toISOString() } : c)));
    } catch (problem) {
      setState({ kind: "error", text: problem instanceof Error ? problem.message : "Could not save the scan. Try again." });
    }
  }

  return (
    <section aria-labelledby="save-heading">
      <h3 id="save-heading">Save to a shipped version</h3>
      <p className={styles.hint}>Saved: the component list, the file name, size and SHA-256 of the image, and the scanner version. Not the firmware.</p>
      <form className={styles.form} onSubmit={save}>
        <div className={styles.field}>
          <label htmlFor="save-release">Shipped version</label>
          <select id="save-release" value={releaseId} onChange={(e) => { setReleaseId(e.target.value); setState({ kind: "idle" }); }}>
            {choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.products?.name ?? "Product"} {c.version}
                {c.scanned_at ? " (has a saved scan)" : ""}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className={styles.button} disabled={state.kind === "saving"}>
          {state.kind === "saving" ? "Saving..." : "Save result"}
        </button>
      </form>
      <div role="status" aria-live="polite">
        {state.kind === "saved" && (
          <p className={styles.notice}>
            Saved to {state.choice.products?.name} {state.choice.version}.{" "}
            <Link href={`/product?id=${state.choice.product_id}`}>View the product</Link>
          </p>
        )}
      </div>
      {state.kind === "error" && (
        <p role="alert" className={styles.error}>
          {state.text}
        </p>
      )}
    </section>
  );
}
