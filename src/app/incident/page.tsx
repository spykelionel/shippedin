import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SignedIn } from "@/lib/backend/use-session";
import styles from "../ui.module.css";
import { IncidentPanel } from "./incident-panel";

export const metadata: Metadata = {
  title: "Incident - ShippedIn",
};

// A static page: the incident id comes from ?id= and the data loads in the browser.
export default function IncidentPage() {
  return (
    <main className={styles.main}>
      <p>
        <Link href="/">ShippedIn</Link> / <Link href="/dashboard">Dashboard</Link> / Incident
      </p>
      <SignedIn what="see this incident">
        <Suspense fallback={<p role="status">Loading incident...</p>}>
          <IncidentPanel />
        </Suspense>
      </SignedIn>
    </main>
  );
}
