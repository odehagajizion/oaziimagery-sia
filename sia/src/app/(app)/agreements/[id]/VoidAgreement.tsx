"use client";

import { useState, useTransition } from "react";
import { voidAgreement, type Result } from "../actions";

export function VoidAgreement({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="self-start text-sm text-red underline">
        Cancel this agreement
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-4 text-sm">
      <label htmlFor="void-reason" className="font-semibold">
        Why is it being cancelled?
      </label>
      <input id="void-reason" value={reason} onChange={(e) => setReason(e.target.value)} className="h-10 rounded-xl border border-line-2 px-3" />
      <div className="flex gap-2">
        <button
          disabled={pending}
          onClick={() => start(async () => setResult(await voidAgreement(id, reason)))}
          className="rounded-xl bg-red px-4 py-2 font-semibold text-white disabled:opacity-60"
        >
          Cancel agreement
        </button>
        <button onClick={() => setOpen(false)} className="rounded-xl border border-line-2 px-4 py-2 font-semibold">
          Keep it
        </button>
      </div>
      {result && <p className={result.ok ? "text-green" : "text-red"}>{result.message}</p>}
    </div>
  );
}
