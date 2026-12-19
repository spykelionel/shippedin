import Link from "next/link";

export default function Home() {
  return (
    <main style={{ maxWidth: "48rem", margin: "0 auto", padding: "2rem 1rem", lineHeight: 1.5 }}>
      <h1>ShippedIn</h1>
      <p>
        Find out which firmware versions you have already shipped contain a component that attackers are now
        exploiting, and see the evidence.
      </p>
      <p>
        <Link href="/scan">Scan a firmware image</Link>. Your firmware stays on this device.
      </p>
      <p>
        <Link href="/dashboard">Dashboard: which shipped versions are in range</Link>
      </p>
      <p>
        <Link href="/products">Your products and shipped versions</Link>
      </p>
      <p>
        <Link href="/account">Sign in or create an account</Link>
      </p>
    </main>
  );
}
