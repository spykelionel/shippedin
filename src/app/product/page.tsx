import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SignedIn } from "@/lib/backend/use-session";
import styles from "../ui.module.css";
import { ProductPanel } from "./product-panel";

export const metadata: Metadata = {
  title: "Product - ShippedIn",
};

// A static page: the product id comes from ?id= and the data loads in the browser.
export default function ProductPage() {
  return (
    <main className={styles.main}>
      <p>
        <Link href="/">ShippedIn</Link> / <Link href="/products">Products</Link>
      </p>
      <SignedIn what="see this product">
        <Suspense fallback={<p role="status">Loading product...</p>}>
          <ProductPanel />
        </Suspense>
      </SignedIn>
    </main>
  );
}
