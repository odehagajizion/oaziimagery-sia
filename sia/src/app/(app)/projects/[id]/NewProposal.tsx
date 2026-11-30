"use client";

import { useState, useTransition } from "react";
import { createProposal, type Result } from "../../proposals/actions";

export function NewProposal({ projectId, templates, label }: { projectId: string; templates: { id: string; name: string }[]; label: string }) {
  const [open, setOpen] = useState(false);
  const [template, setTemplate] = useState(templates[0]?.id ?? "");
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="inline-flex h-10 items-center rounded-xl bg-blue px-4 text-sm font-semibold text-white">
        {label}
      </button>
    );
  }
  return (
    <div className="flex w-full flex-col gap-2 rounded-2xl border border-line bg-paper p-4">
      <label htmlFor="tpl" className="text-sm font-semibold">
        Start from a template
      </label>
      <select id="tpl" value={template} onChange={(e) => setTemplate(e.target.value)} className="h-11 rounded-xl border border-line-2 bg-white px-3">
        {templates.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
        <option value="">Blank proposal</option>
      </select>
      <div className="flex gap-2">
        <button
          onClick={() => start(async () => setResult(await createProposal(projectId, template || null)))}
          disabled={pending}
          className="rounded-xl bg-blue px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
        >
          {pending ? "Creating…" : "Create draft"}
        </button>
        <button onClick={() => setOpen(false)} className="rounded-xl border border-line-2 bg-white px-4 py-2.5 text-sm font-semibold">
          Cancel
        </button>
      </div>
      {result && !result.ok && (
        <p role="alert" className="text-sm text-red">
          {result.message}
        </p>
      )}
    </div>
  );
}
