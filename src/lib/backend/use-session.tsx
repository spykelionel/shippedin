"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { backend, backendReady } from "./client";

export type Session =
  | { kind: "no-backend" }
  | { kind: "checking" }
  | { kind: "signed-out" }
  | { kind: "signed-in"; userId: string; email: string };

// Reads the sign-in state once on load, in browser code only.
export function useSession(): Session {
  const [session, setSession] = useState<Session>(backendReady ? { kind: "checking" } : { kind: "no-backend" });
  useEffect(() => {
    if (!backendReady) return;
    let live = true;
    backend()
      .auth.getSession()
      .then(({ data }) => {
        if (!live) return;
        const user = data?.session?.user;
        setSession(user ? { kind: "signed-in", userId: user.id, email: user.email ?? "your account" } : { kind: "signed-out" });
      });
    return () => {
      live = false;
    };
  }, []);
  return session;
}

// Shows its children only to a signed-in user, and a plain message otherwise.
export function SignedIn({ what, children }: { what: string; children: ReactNode }) {
  const session = useSession();
  if (session.kind === "checking") return <p role="status">Checking sign-in...</p>;
  if (session.kind === "no-backend") return <p role="status">Sign-in is not set up on this build yet, so {what} is not available.</p>;
  if (session.kind === "signed-out") {
    return (
      <p>
        <Link href="/account">Sign in</Link> to {what}.
      </p>
    );
  }
  return <>{children}</>;
}
