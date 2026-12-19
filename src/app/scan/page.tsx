import type { Metadata } from "next";
import Link from "next/link";
import { ScanPanel } from "./scan-panel";
import styles from "./scan.module.css";

export const metadata: Metadata = {
  title: "Scan a firmware image - ShippedIn",
  description: "List the components inside a firmware image, in your browser. The image is never uploaded.",
};

export default function ScanPage() {
  return (
    <main className={styles.main}>
      <p>
        <Link href="/">ShippedIn</Link>
      </p>
      <h1>Scan a firmware image</h1>
      <p>
        ShippedIn lists the open source components inside a firmware image and shows the file and text that prove each
        version.
      </p>
      <ScanPanel />
    </main>
  );
}
