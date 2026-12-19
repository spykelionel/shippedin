"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { backend, backendReady } from "@/lib/backend/client";

type AuthError = { code?: string; status?: number; message?: string } | null | undefined;

// Plain sentences for the auth errors a user can act on. error.message is for logs only.
function authErrorText(error: AuthError): string {
  if (!error) return "";
  if (error.status === 0) return "Cannot reach the server. Check your connection and try again.";
  switch (error.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return "That email and password do not match an account.";
    case "PASSWORD_TOO_SHORT":
      return "Use a password of at least 12 characters.";
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "An account with that email already exists. Sign in instead.";
    case "EMAIL_NOT_VERIFIED":
      return "Confirm your email first, using the link we sent you.";
    default:
      return "Something went wrong. Try again.";
  }
}

type View = { kind: "checking" } | { kind: "signed-out"; notice?: string } | { kind: "signed-in"; email: string };

export function AccountPanel() {
  if (!backendReady) {
    return (
      <p role="status">
        Sign-in is not set up on this build yet. You can still <Link href="/scan">scan a firmware image</Link>.
      </p>
    );
  }
  return <Account />;
}

function Account() {
  const [view, setView] = useState<View>({ kind: "checking" });

  useEffect(() => {
    let live = true;
    backend()
      .auth.getSession()
      .then(({ data }) => {
        if (!live) return;
        const user = data?.session?.user;
        setView(user ? { kind: "signed-in", email: user.email ?? "your account" } : { kind: "signed-out" });
      });
    return () => {
      live = false;
    };
  }, []);

  async function signOut() {
    await backend().auth.signOut();
    setView({ kind: "signed-out" });
  }

  if (view.kind === "checking") return <p role="status">Checking sign-in...</p>;
  if (view.kind === "signed-out") {
    return (
      <SignInForm
        notice={view.notice}
        onSignedIn={(email) => setView({ kind: "signed-in", email })}
        onNotice={(notice) => setView({ kind: "signed-out", notice })}
      />
    );
  }

  return (
    <>
      <p>
        Signed in as <strong>{view.email}</strong>.{" "}
        <button type="button" onClick={signOut}>
          Sign out
        </button>
      </p>
      <p>
        <Link href="/scan">Scan a firmware image</Link>
      </p>
      <TestNotes />
    </>
  );
}

function SignInForm(props: { notice?: string; onSignedIn: (email: string) => void; onNotice: (notice: string) => void }) {
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const auth = backend().auth;
    if (mode === "sign-up") {
      const { data, error } = await auth.signUp.email({ email, password, name: email.split("@")[0] });
      setBusy(false);
      if (error) return setError(authErrorText(error));
      // With email verification on, sign-up returns no session until the link is opened.
      if (!data?.session) return props.onNotice("Check your email and open the link to confirm your account, then sign in.");
      return props.onSignedIn(email);
    }
    const { error } = await auth.signIn.email({ email, password });
    setBusy(false);
    if (error) return setError(authErrorText(error));
    props.onSignedIn(email);
  }

  function switchMode() {
    setMode(mode === "sign-in" ? "sign-up" : "sign-in");
    setError("");
  }

  const title = mode === "sign-in" ? "Sign in" : "Create an account";
  return (
    <section aria-labelledby="auth-heading">
      <h2 id="auth-heading">{title}</h2>
      {props.notice && <p role="status">{props.notice}</p>}
      <form onSubmit={submit}>
        <p>
          <label htmlFor="auth-email">Email</label>
          <br />
          <input id="auth-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </p>
        <p>
          <label htmlFor="auth-password">Password</label>
          <br />
          <input
            id="auth-password"
            type="password"
            autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
            minLength={12}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </p>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={busy}>
          {busy ? "Please wait..." : title}
        </button>
      </form>
      <p>
        <button type="button" onClick={switchMode}>
          {mode === "sign-in" ? "No account yet? Create one" : "Have an account? Sign in"}
        </button>
      </p>
    </section>
  );
}

type Note = { id: number; body: string };

// Milestone 0 check of the owner-only test table: each user sees only their own notes.
function TestNotes() {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");

  const show = useCallback((result: { data: Note[] | null; error: unknown }) => {
    if (result.error) setError("Could not load your notes. Try again.");
    else setNotes(result.data ?? []);
  }, []);

  const query = useCallback(() => backend().from("test_notes").select("id, body").order("id"), []);

  useEffect(() => {
    let live = true;
    query().then((result) => live && show(result));
    return () => {
      live = false;
    };
  }, [query, show]);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    const body = text.trim();
    if (!body) return;
    const { error } = await backend().from("test_notes").insert({ body });
    if (error) return setError("Could not save the note. Try again.");
    setText("");
    setError("");
    show(await query());
  }

  return (
    <section aria-labelledby="notes-heading">
      <h2 id="notes-heading">Test notes</h2>
      <p>A temporary check that saving works and that each account sees only its own rows.</p>
      <form onSubmit={add}>
        <label htmlFor="note-text">Note</label>{" "}
        <input id="note-text" value={text} onChange={(e) => setText(e.target.value)} maxLength={200} />{" "}
        <button type="submit">Save</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {notes === null ? (
        <p role="status">Loading notes...</p>
      ) : notes.length === 0 ? (
        <p>No notes yet.</p>
      ) : (
        <ul>
          {notes.map((n) => (
            <li key={n.id}>{n.body}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
