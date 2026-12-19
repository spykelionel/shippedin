import type { Metadata } from "next";
import Link from "next/link";
import { SignedIn } from "@/lib/backend/use-session";
import styles from "../ui.module.css";
import { DashboardPanel } from "./dashboard-panel";

export const metadata: Metadata = {
  title: "Dashboard - ShippedIn",
};

// A static page: the advisory file and your saved scans load in the browser.
export default function DashboardPage() {
  return (
    <main className={styles.main}>
      <p>
        <Link href="/">ShippedIn</Link> / Dashboard
      </p>
      <h1>Which shipped versions are in range</h1>
      <SignedIn what="see which of your shipped versions are in range">
        <DashboardPanel />
      </SignedIn>
    </main>
  );
}
