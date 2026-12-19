import type { Metadata } from "next";
import Link from "next/link";
import { SignedIn } from "@/lib/backend/use-session";
import styles from "../ui.module.css";
import { ProductsPanel } from "./products-panel";

export const metadata: Metadata = {
  title: "Products - ShippedIn",
};

export default function ProductsPage() {
  return (
    <main className={styles.main}>
      <p>
        <Link href="/">ShippedIn</Link>
      </p>
      <h1>Products</h1>
      <p>Each product holds the firmware versions you have shipped, with the units sold and a saved scan.</p>
      <SignedIn what="manage your products">
        <ProductsPanel />
      </SignedIn>
    </main>
  );
}
