"use client";

import { useState, useTransition } from "react";
import { saveAgreement, type Result } from "../actions";

type Section = { heading: string; body: string; from_template?: boolean };

// Draft clauses: edit, add or remove before signing and sending.
export function AgreementEditor({ id, sections: initial }: { id: string; sections: Section[] }) {
  const [sections, setSections] = useState(initial.map((s) => ({ ...s, from_template: s.from_template ?? false })));
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const set = (i: number, patch: Partial<Section>) =>
    setSections((all) => all.map((s, k) => (k === i ? { ...s, ...patch, from_template: patch.body !== undefined || patch.heading !== undefined ? false : s.from_template } : s)));

  return (
    <div className="flex flex-col gap-4">
      {sections.map((s, i) => (
        <div key={i} className="flex flex-col gap-2 border-b border-line pb-4">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-muted">{i + 1}.</span>
            <input
              value={s.heading}
              onChange={(e) => set(i, { heading: e.target.value })}
              aria-label={`Clause ${i + 1} heading`}
              className="flex-1 rounded-lg border border-line-2 px-2.5 py-1.5 font-semibold"
            />
            {s.from_template && <span className="shrink-0 rounded-full bg-cream px-2.5 py-1 text-xs text-muted">From template</span>}
            <button
              type="button"
              onClick={() => setSections((all) => all.filter((_, k) => k !== i))}
              aria-label={`Remove clause ${i + 1}`}
              className="text-sm text-red underline"
            >
              Remove
            </button>
          </div>
          <textarea
            value={s.body}
            onChange={(e) => set(i, { body: e.target.value })}
            rows={Math.min(8, Math.max(3, Math.ceil(s.body.length / 90)))}
            aria-label={`Clause ${i + 1} text`}
            className="rounded-lg border border-line-2 px-2.5 py-2 text-[15px] leading-relaxed"
          />
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSections((all) => [...all, { heading: "New clause", body: "", from_template: false }])}
          className="rounded-xl border border-line-2 bg-white px-4 py-2 text-sm font-semibold"
        >
          Add clause
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => start(async () => setResult(await saveAgreement(id, sections.map((s) => ({ ...s, from_template: Boolean(s.from_template) })))))}
          className="rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
        >
          {pending ? "Saving…" : "Save terms"}
        </button>
        {result && <span className={`text-sm ${result.ok ? "text-green" : "text-red"}`}>{result.message}</span>}
      </div>
      <p className="text-sm text-muted">Every clause is editable until it&apos;s sent. After both parties sign, it&apos;s locked and stored as a PDF.</p>
    </div>
  );
}
