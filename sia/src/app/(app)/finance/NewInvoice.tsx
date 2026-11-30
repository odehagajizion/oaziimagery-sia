"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createInvoice, type Result } from "../invoices/actions";

const field = "h-11 rounded-xl border border-line-2 bg-white px-3 font-normal";

// Raise another invoice, usually the balance on delivery.
export function NewInvoice({ projects }: { projects: { id: string; title: string; org: string }[] }) {
  const router = useRouter();
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  if (!projects.length) return null;
  return (
    <form
      action={(fd) =>
        start(async () => {
          const r = await createInvoice(fd);
          setResult(r);
          if (r.ok && r.url) router.push(r.url);
        })
      }
      className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5"
    >
      <h2 className="text-lg font-semibold">New invoice</h2>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Project
        <select name="project_id" className={field}>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title} · {p.org}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Type
          <select name="kind" className={field} defaultValue="balance">
            <option value="balance">Balance</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Amount (₦)
          <input name="amount" inputMode="decimal" required placeholder="2,400,000" className={field} />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Description
        <input name="label" placeholder="For example: Balance on delivery · Harvest of Hope" className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Due
        <input name="due_on" type="date" className={field} />
      </label>
      <button disabled={pending} className="h-11 rounded-xl bg-blue font-semibold text-white disabled:opacity-60">
        {pending ? "Sending…" : "Send invoice to client"}
      </button>
      {result && !result.ok && (
        <p role="alert" className="text-sm text-red">
          {result.message}
        </p>
      )}
    </form>
  );
}
