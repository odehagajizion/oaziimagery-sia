"use client";

import { useState, useTransition } from "react";
import { deleteDraft, saveProposal, sendProposal, type Result } from "../actions";
import { parseNaira } from "@/lib/pipeline";
import { naira } from "@/lib/format";

type Draft = {
  id: string;
  title: string;
  summary: string;
  deliverables: string;
  shootDays: string;
  shootLocation: string;
  fee: string;
  depositPercent: number;
  validUntil: string;
};

const field = "rounded-xl border border-line-2 bg-white px-3 py-2.5";

export function ProposalEditor({ proposal: p }: { proposal: Draft }) {
  const [fee, setFee] = useState(p.fee);
  const [deposit, setDeposit] = useState(p.depositPercent);
  const [result, setResult] = useState<Result | null>(null);
  const [confirmSend, setConfirmSend] = useState(false);
  const [pending, start] = useTransition();

  const kobo = parseNaira(fee);
  // Each button submits the form to its own action with the current fields.
  const run = (fn: (fd: FormData) => Promise<Result>) => (fd: FormData) =>
    start(async () => {
      setResult(await fn(fd));
      setConfirmSend(false);
    });

  if (result?.ok && result.message.startsWith("Sent")) {
    return (
      <p role="status" className="rounded-2xl bg-green-tint px-5 py-4 font-medium text-green">
        {result.message}
      </p>
    );
  }

  return (
    <form className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
      <section className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-5 sm:p-6">
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Title
          <input name="title" defaultValue={p.title} className={`${field} font-normal`} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Summary for the client
          <textarea name="summary" rows={4} defaultValue={p.summary} className={`${field} font-normal`} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Deliverables, one per line
          <textarea name="deliverables" rows={6} defaultValue={p.deliverables} className={`${field} font-normal`} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Shoot days
            <input name="shoot_days" type="number" min={0} defaultValue={p.shootDays} className={`${field} font-normal`} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Where
            <input name="shoot_location" defaultValue={p.shootLocation} placeholder="For example: Delta State" className={`${field} font-normal`} />
          </label>
        </div>
      </section>

      <section className="flex flex-col gap-4 self-start rounded-2xl border border-line bg-white p-5 sm:p-6">
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Fee (₦)
          <input name="fee" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="4,800,000" className={`${field} font-normal`} />
          <span className="font-normal text-muted">{kobo != null ? naira(kobo) : fee.trim() ? "Write a number, for example 4,800,000 or 4.8m" : " "}</span>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Deposit before production (%)
          <input name="deposit_percent" type="number" min={0} max={100} value={deposit} onChange={(e) => setDeposit(Number(e.target.value))} className={`${field} font-normal`} />
          {kobo != null && <span className="font-normal text-muted">{naira(Math.round((kobo * deposit) / 100))} deposit</span>}
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Valid until
          <input name="valid_until" type="date" defaultValue={p.validUntil} className={`${field} font-normal`} />
        </label>

        <div className="flex flex-col gap-2 border-t border-line pt-4">
          <button formAction={run((fd) => saveProposal(p.id, fd))} disabled={pending} className="h-11 rounded-xl border border-line-2 bg-white font-semibold">
            {pending ? "Saving…" : "Save draft"}
          </button>
          {!confirmSend ? (
            <button type="button" onClick={() => setConfirmSend(true)} disabled={pending} className="h-11 rounded-xl bg-blue font-semibold text-white">
              Send to client
            </button>
          ) : (
            <div className="flex flex-col gap-2 rounded-xl bg-blue-tint p-3 text-sm text-blue-deep">
              <p>
                The client will see this in their space and get an email. You can&apos;t edit it after sending; to change it, write a new
                version.
              </p>
              <div className="flex gap-2">
                <button formAction={run((fd) => sendProposal(p.id, fd))} disabled={pending} className="rounded-xl bg-blue px-4 py-2 font-semibold text-white">
                  Yes, send it
                </button>
                <button type="button" onClick={() => setConfirmSend(false)} className="rounded-xl border border-line-2 bg-white px-4 py-2 font-semibold text-ink">
                  Not yet
                </button>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              if (window.confirm("Delete this draft? This can't be undone.")) start(async () => setResult(await deleteDraft(p.id)));
            }}
            className="mt-1 text-sm text-red underline"
          >
            Delete draft
          </button>
        </div>
        {result && (
          <p role="status" className={`rounded-xl px-3 py-2 text-sm font-medium ${result.ok ? "bg-green-tint text-green" : "bg-red-tint text-red"}`}>
            {result.message}
          </p>
        )}
      </section>
    </form>
  );
}
