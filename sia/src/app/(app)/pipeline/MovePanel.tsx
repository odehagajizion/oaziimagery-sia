"use client";

import { useState, useTransition } from "react";
import { Icons } from "@/components/icons";
import { STAGES } from "@/lib/format";
import { moveStage, recordGate, type Result } from "../proposals/actions";

type Props = {
  projectId: string;
  title: string;
  step: { to: number; ok: boolean; message: string; gate?: 1 | 2 };
  canMove: boolean;
  isAdmin: boolean;
};

// The strip under the board: what the selected project needs, and the move.
export function MovePanel({ projectId, title, step, canMove, isAdmin }: Props) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<Result | null>(null);
  const [recording, setRecording] = useState(false);
  const [note, setNote] = useState("");

  const move = () => start(async () => setResult(await moveStage(projectId, step.to)));
  const record = () =>
    start(async () => {
      const r = await recordGate(projectId, step.gate!, note);
      setResult(r);
      if (r.ok) {
        setRecording(false);
        setNote("");
      }
    });

  return (
    <div className="mt-4 flex flex-col gap-3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-stretch">
        <p
          className={`flex flex-1 gap-2 rounded-2xl px-4 py-3 text-[15px] ${step.ok ? "bg-green-tint text-green" : "bg-amber-tint text-amber"}`}
        >
          {step.ok ? <span aria-hidden>✓</span> : <Icons.lock width={16} height={16} className="mt-1 shrink-0" />}
          <span>{step.message}</span>
        </p>
        {canMove && (
          <button
            onClick={move}
            disabled={!step.ok || pending}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-blue px-6 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            → Move to {STAGES[step.to]}
          </button>
        )}
      </div>

      {/* Until e-signing and Paystack arrive, an admin records gates done outside SIA. */}
      {!step.ok && step.gate && isAdmin && (
        <div className="rounded-2xl border border-line bg-white p-4 text-sm">
          {!recording ? (
            <button onClick={() => setRecording(true)} className="font-semibold text-blue underline">
              {step.gate === 1 ? "Record that the agreement was signed outside SIA" : "Record that the deposit was paid outside SIA"}
            </button>
          ) : (
            <div className="flex flex-col gap-2">
              <label htmlFor="gate-note" className="font-semibold">
                {step.gate === 1 ? `How was ${title}'s agreement signed?` : `How was ${title}'s deposit paid?`}
              </label>
              <input
                id="gate-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={step.gate === 1 ? "For example: signed on paper, 30 Nov, copy in Drive" : "For example: bank transfer, 30 Nov, ref 12345"}
                className="h-11 rounded-xl border border-line-2 px-3"
              />
              <p className="text-muted">This is kept in the project&apos;s history and the audit log. E-signing and Paystack replace it in phase 3.</p>
              <div className="flex gap-2">
                <button onClick={record} disabled={pending} className="rounded-xl bg-ink px-4 py-2.5 font-semibold text-white disabled:opacity-60">
                  Record it
                </button>
                <button onClick={() => setRecording(false)} className="rounded-xl border border-line-2 px-4 py-2.5 font-semibold">
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {result && (
        <p role="status" className={`rounded-xl px-4 py-3 text-sm font-medium ${result.ok ? "bg-green-tint text-green" : "bg-red-tint text-red"}`}>
          {result.message}
        </p>
      )}
    </div>
  );
}
