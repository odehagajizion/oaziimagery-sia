"use client";

import { useState, useTransition } from "react";
import { SignaturePad } from "@/components/SignaturePad";
import { signAndSend, type Result } from "../actions";

// Admin signs for OAZI. Sending locks the terms.
export function SignAndSend({ id, defaultName }: { id: string; defaultName: string }) {
  const [name, setName] = useState(defaultName);
  const [path, setPath] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5">
      <h2 className="text-lg font-semibold">Sign for OAZI and send</h2>
      <p className="text-sm text-muted">Save any changes to the terms first. Sending locks them; the client then signs on their phone.</p>
      <SignaturePad onChange={setPath} label="Your signature" />
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Your full name
        <input value={name} onChange={(e) => setName(e.target.value)} className="h-11 rounded-xl border border-line-2 px-3 font-normal" />
      </label>
      <button
        disabled={pending || !path || !name.trim()}
        onClick={() => start(async () => setResult(await signAndSend(id, name, path)))}
        className="h-12 rounded-xl bg-blue font-semibold text-white disabled:opacity-50"
      >
        {pending ? "Signing…" : "Sign and send to client"}
      </button>
      {result && (
        <p role="status" className={`rounded-xl px-3 py-2 text-sm font-medium ${result.ok ? "bg-green-tint text-green" : "bg-red-tint text-red"}`}>
          {result.message}
        </p>
      )}
    </section>
  );
}
