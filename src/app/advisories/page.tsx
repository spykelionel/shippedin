import type { Metadata } from "next";
import Link from "next/link";
import { SignedIn } from "@/lib/backend/use-session";
import styles from "../ui.module.css";
import { AdvisoriesPanel } from "./advisories-panel";

export const metadata: Metadata = {
  title: "Your advisories - ShippedIn",
};

export default function AdvisoriesPage() {
  return (
    <main className={styles.main}>
      <p>
        <Link href="/">ShippedIn</Link> / <Link href="/dashboard">Dashboard</Link> / Your advisories
      </p>
      <h1>Advisories you entered</h1>
      <p>
        Enter a component and version range from a supplier or a security bulletin. The dashboard checks it against your saved scans the
        same way as the advisories in the daily file.
      </p>
      <SignedIn what="manage your advisories">
        <AdvisoriesPanel />
      </SignedIn>
    </main>
  );
}
