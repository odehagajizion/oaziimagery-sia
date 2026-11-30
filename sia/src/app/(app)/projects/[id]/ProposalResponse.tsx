"use client";

import { useState, useTransition } from "react";
import { respondToProposal, type Result } from "../../proposals/actions";

// Client: accept in one tap, or ask for changes with a note.
export function ProposalResponse({ proposalId }: { proposalId: string }) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();

  if (result?.ok) {
    return (
      <p role="status" className="mt-5 rounded-xl bg-green-tint px-4 py-3 text-sm font-medium text-green">
        {result.message}
      </p>
    );
  }
  return (
    <div className="mt-5 flex flex-col gap-3">
      {!asking ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            onClick={() => start(async () => setResult(await respondToProposal(proposalId, true, "")))}
            disabled={pending}
            className="h-12 rounded-xl bg-blue px-6 font-semibold text-white disabled:opacity-60"
          >
            {pending ? "Saving…" : "Accept proposal"}
          </button>
          <button onClick={() => setAsking(true)} className="h-12 rounded-xl border border-line-2 bg-white px-6 font-semibold">
            Ask for changes
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <label htmlFor="changes" className="font-semibold">
            What would you like changed?
          </label>
          <textarea
            id="changes"
            rows={4}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="rounded-xl border border-line-2 bg-white p-3"
            placeholder="For example: could the film be shorter, with more cutdowns for WhatsApp?"
          />
          <div className="flex gap-2">
            <button
              onClick={() => start(async () => setResult(await respondToProposal(proposalId, false, note)))}
              disabled={pending}
              className="h-11 rounded-xl bg-ink px-5 font-semibold text-white disabled:opacity-60"
            >
              Send my notes
            </button>
            <button onClick={() => setAsking(false)} className="h-11 rounded-xl border border-line-2 bg-white px-5 font-semibold">
              Back
            </button>
          </div>
        </div>
      )}
      {result && !result.ok && (
        <p role="alert" className="text-sm text-red">
          {result.message}
        </p>
      )}
      <p className="text-xs text-muted">Accepting doesn&apos;t sign anything yet. Your service agreement follows for you to review and sign.</p>
    </div>
  );
}
