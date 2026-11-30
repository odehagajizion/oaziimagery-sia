"use client";

import { useState, useTransition } from "react";
import { recordManualPayment, type Result } from "../actions";

// Admin: record a payment that came in outside Paystack.
export function ManualPayment({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="mt-3 text-sm font-semibold text-blue underline">
        Record a payment made outside Paystack
      </button>
    );
  }
  return (
    <div className="mt-3 flex flex-col gap-2 rounded-2xl border border-line bg-paper p-4 text-sm">
      <label className="flex flex-col gap-1 font-semibold">
        Bank reference
        <input value={reference} onChange={(e) => setReference(e.target.value)} className="h-10 rounded-xl border border-line-2 bg-white px-3 font-normal" />
      </label>
      <label className="flex flex-col gap-1 font-semibold">
        Note
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="For example: transfer to GTBank, confirmed on statement 30 Nov"
          className="h-10 rounded-xl border border-line-2 bg-white px-3 font-normal"
        />
      </label>
      <p className="text-muted">This marks the invoice paid for the full amount and, for a deposit, starts production. It&apos;s kept in the audit log.</p>
      <div className="flex gap-2">
        <button
          disabled={pending}
          onClick={() => start(async () => setResult(await recordManualPayment(id, reference, note)))}
          className="rounded-xl bg-ink px-4 py-2 font-semibold text-white disabled:opacity-60"
        >
          Record payment
        </button>
        <button onClick={() => setOpen(false)} className="rounded-xl border border-line-2 bg-white px-4 py-2 font-semibold">
          Cancel
        </button>
      </div>
      {result && <p className={result.ok ? "text-green" : "text-red"}>{result.message}</p>}
    </div>
  );
}
