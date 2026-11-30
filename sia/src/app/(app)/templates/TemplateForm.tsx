"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveTemplate, type Result } from "./actions";

type T = {
  id: string;
  name: string;
  service: string;
  summary: string;
  deliverables: string;
  shootDays: string;
  fee: string;
  depositPercent: number;
  active: boolean;
};

const field = "rounded-xl border border-line-2 bg-white px-3 py-2.5 font-normal";

export function TemplateForm({ template: t }: { template: T | null }) {
  const router = useRouter();
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      action={(fd) =>
        start(async () => {
          const r = await saveTemplate(t?.id ?? null, fd);
          setResult(r);
          if (r.ok && !t && r.id) router.replace(`/templates?id=${r.id}`);
        })
      }
      className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-5 sm:p-6"
    >
      <Link href="/templates" className="text-sm font-semibold text-blue lg:hidden">
        ← Templates
      </Link>
      <h2 className="text-xl font-bold">{t ? t.name : "New template"}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Name
          <input name="name" required defaultValue={t?.name} className={field} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Service
          <input name="service" defaultValue={t?.service} placeholder="For example: Documentary or brand film" className={field} />
        </label>
      </div>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Summary
        <textarea name="summary" rows={3} defaultValue={t?.summary} className={field} />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Deliverables, one per line
        <textarea name="deliverables" rows={5} defaultValue={t?.deliverables} className={field} />
      </label>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Shoot days
          <input name="shoot_days" type="number" min={0} defaultValue={t?.shootDays} className={field} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Starting fee (₦, optional)
          <input name="fee" inputMode="decimal" defaultValue={t?.fee} className={field} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Deposit (%)
          <input name="deposit_percent" type="number" min={0} max={100} defaultValue={t?.depositPercent ?? 50} className={field} />
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input name="active" type="checkbox" defaultChecked={t?.active ?? true} className="h-5 w-5" />
        Offer this template when writing proposals
      </label>
      <div className="flex items-center gap-3">
        <button disabled={pending} className="h-11 rounded-xl bg-blue px-5 font-semibold text-white disabled:opacity-60">
          {pending ? "Saving…" : "Save template"}
        </button>
        {result && (
          <span role="status" className={`text-sm font-medium ${result.ok ? "text-green" : "text-red"}`}>
            {result.message}
          </span>
        )}
      </div>
    </form>
  );
}
