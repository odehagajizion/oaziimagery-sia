"use client";

import { useState, useTransition } from "react";
import { Icons } from "@/components/icons";
import { payInvoice, type Result } from "../actions";

const METHODS = [
  { id: "card", label: "Card (Paystack)" },
  { id: "bank_transfer", label: "Bank transfer" },
  { id: "ussd", label: "USSD" },
];

// Journey step 6: choose how to pay, then continue on Paystack's secure page.
export function PayInvoice({ id, amount }: { id: string; amount: string }) {
  const [method, setMethod] = useState("card");
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">Pay with</h2>
      <div role="radiogroup" aria-label="Payment method" className="flex flex-col gap-2">
        {METHODS.map((m) => (
          <label
            key={m.id}
            className={`flex cursor-pointer items-center gap-3 rounded-2xl border bg-white px-4 py-4 text-[17px] font-semibold ${method === m.id ? "border-2 border-blue" : "border-line"}`}
          >
            <input type="radio" name="method" value={m.id} checked={method === m.id} onChange={() => setMethod(m.id)} className="h-5 w-5 accent-blue" />
            {m.label}
          </label>
        ))}
      </div>
      <p className="flex gap-2 rounded-2xl bg-blue-tint px-4 py-3 text-sm text-blue-deep">
        <Icons.lock width={16} height={16} className="mt-0.5 shrink-0" />
        Production starts as soon as your payment is confirmed. You get a receipt by email.
      </p>
      <button
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await payInvoice(id, method);
            setResult(r);
            if (r.ok && r.url) window.location.href = r.url;
          })
        }
        className="inline-flex h-14 items-center justify-center gap-2 rounded-xl bg-blue text-lg font-semibold text-white disabled:opacity-60"
      >
        <Icons.lock width={18} height={18} /> {pending ? "Opening Paystack…" : `Pay ${amount}`}
      </button>
      {result && !result.ok && (
        <p role="alert" className="text-sm text-red">
          {result.message}
        </p>
      )}
      <p className="text-xs text-muted">You pay on Paystack&apos;s secure page. OAZI never sees your card details.</p>
    </section>
  );
}
