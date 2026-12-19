"use client";

import { Authenticator } from "@aws-amplify/ui-react";
import "@aws-amplify/ui-react/styles.css";
import { generateClient } from "aws-amplify/data";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { Schema } from "../../../amplify/data/resource";
import { backendReady } from "@/lib/amplify/outputs";

export function AccountPanel() {
  if (!backendReady) {
    return (
      <p role="status">
        Sign-in is not set up on this build yet. You can still <Link href="/scan">scan a firmware image</Link>.
      </p>
    );
  }
  return (
    <Authenticator loginMechanisms={["email"]}>
      {({ signOut, user }) => (
        <>
          <p>
            Signed in as <strong>{user?.signInDetails?.loginId}</strong>.{" "}
            <button type="button" onClick={signOut}>
              Sign out
            </button>
          </p>
          <p>
            <Link href="/scan">Scan a firmware image</Link>
          </p>
          <TestNotes />
        </>
      )}
    </Authenticator>
  );
}

type Note = Schema["TestNote"]["type"];

// Milestone 0 check of the owner-only test model: each user sees only their own notes.
function TestNotes() {
  const [client] = useState(() => generateClient<Schema>());
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const show = useCallback((result: { data: Note[]; errors?: { message: string }[] }) => {
    if (result.errors?.length) setError(result.errors.map((e) => e.message).join("; "));
    else setNotes(result.data);
  }, []);

  const load = useCallback(async () => show(await client.models.TestNote.list()), [client, show]);

  useEffect(() => {
    let live = true;
    client.models.TestNote.list().then(
      (result) => live && show(result),
      (problem: unknown) => live && setError(problem instanceof Error ? problem.message : String(problem)),
    );
    return () => {
      live = false;
    };
  }, [client, show]);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    const { errors } = await client.models.TestNote.create({ text: text.trim() });
    if (errors?.length) setError(errors.map((e) => e.message).join("; "));
    else {
      setText("");
      await load();
    }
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
            <li key={n.id}>{n.text}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
