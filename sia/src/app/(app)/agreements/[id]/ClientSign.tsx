"use client";

import { useState, useTransition } from "react";
import { SignaturePad } from "@/components/SignaturePad";
import { clientSign, type Result } from "../actions";

// The client's signing step, phone-first (journey step 5).
export function ClientSign({ id, organisation }: { id: string; organisation: string }) {
  const [name, setName] = useState("");
  const [path, setPath] = useState("");
  const [consent, setConsent] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();

  if (result?.ok) {
    return (
      <p role="status" className="rounded-2xl bg-green-tint px-5 py-4 font-medium text-green">
        {result.message}
      </p>
    );
  }
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Your signature</h2>
      <SignaturePad onChange={setPath} label="Your signature" />
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Type your full name
        <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className="h-12 rounded-xl border border-line-2 bg-white px-3 font-normal" />
      </label>
      <label className="flex items-start gap-3 text-[15px]">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-blue" />
        <span>I agree to the terms on behalf of {organisation}.</span>
      </label>
      <button
        disabled={pending || !path || !name.trim() || !consent}
        onClick={() => start(async () => setResult(await clientSign(id, name, path, consent)))}
        className="h-14 rounded-xl bg-blue text-lg font-semibold text-white disabled:opacity-50"
      >
        {pending ? "Signing…" : "✎ Sign agreement"}
      </button>
      {result && !result.ok && (
        <p role="alert" className="text-sm text-red">
          {result.message}
        </p>
      )}
      <p className="text-xs text-muted">Your signature is recorded with the time, your device and the email code you signed in with.</p>
    </section>
  );
}
