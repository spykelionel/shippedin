import type { Metadata } from "next";
import Link from "next/link";
import { AccountPanel } from "./account-panel";

export const metadata: Metadata = {
  title: "Account - ShippedIn",
};

export default function AccountPage() {
  return (
    <main style={{ maxWidth: "48rem", margin: "0 auto", padding: "1.5rem 1rem 4rem", lineHeight: 1.5 }}>
      <p>
        <Link href="/">ShippedIn</Link>
      </p>
      <h1>Account</h1>
      <AccountPanel />
    </main>
  );
}
