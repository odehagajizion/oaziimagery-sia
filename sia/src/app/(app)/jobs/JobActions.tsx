"use client";

import { useRef, useState, useTransition } from "react";
import { clientRespond, reviewVersion, submitVersion, type Result } from "./actions";

const field = "w-full rounded-xl border border-line-2 bg-white px-3 text-[15px] font-normal";
const primary = "h-11 rounded-xl bg-blue px-4 text-sm font-semibold text-white disabled:opacity-60";
const secondary = "h-11 rounded-xl border border-line-2 bg-white px-4 text-sm font-semibold disabled:opacity-60";

function Feedback({ result }: { result: Result | null }) {
  if (!result) return null;
  return (
    <p role={result.ok ? "status" : "alert"} className={`text-sm ${result.ok ? "text-green" : "text-red"}`}>
      {result.message}
    </p>
  );
}

// Editor (or lead): paste the review link for the next version.
export function SubmitVersion({ projectId, jobId, next }: { projectId: string; jobId: string; next: number }) {
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={form}
      action={(fd) =>
        start(async () => {
          const r = await submitVersion(projectId, jobId, fd);
          setResult(r);
          if (r.ok) form.current?.reset();
        })
      }
      className="flex flex-col gap-3"
    >
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Review link for v{next}
        <input name="review_url" type="url" required inputMode="url" placeholder="https://vimeo.com/… or https://frame.io/…" className={`${field} h-11`} />
        <span className="font-normal text-muted">Vimeo, Frame.io, YouTube (unlisted) or a Drive link the team and client can open.</span>
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Note to the lead (optional)
        <textarea name="note" rows={2} placeholder="What changed in this cut" className={`${field} py-2`} />
      </label>
      <button disabled={pending} className={`${primary} self-start`}>{pending ? "Sending…" : `Send v${next} for review`}</button>
      <Feedback result={result} />
    </form>
  );
}

// Lead: send the cut on to the client, or back to the editor with notes.
export function LeadReview({ projectId, jobId, versionId }: { projectId: string; jobId: string; versionId: string }) {
  const [note, setNote] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const act = (send: boolean) => start(async () => setResult(await reviewVersion(projectId, jobId, versionId, send, note)));
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-paper p-4">
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Notes for the editor
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="Needed to ask for changes. Never shown to the client." className={`${field} py-2`} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button disabled={pending} onClick={() => act(true)} className={primary}>Send to client</button>
        <button disabled={pending || !note.trim()} onClick={() => act(false)} className={secondary}>Ask editor for changes</button>
      </div>
      <Feedback result={result} />
    </div>
  );
}

// Client: approve, or say what to change. One tap each.
export function ClientReview({ projectId, versionId }: { projectId: string; versionId: string }) {
  const [changing, setChanging] = useState(false);
  const [note, setNote] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  if (result?.ok) return <Feedback result={result} />;
  return (
    <div className="flex flex-col gap-3">
      {changing ? (
        <>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            What would you like changed?
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} autoFocus placeholder="For example: at 1:20, use the shot of the women at the market instead." className={`${field} py-2`} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button disabled={pending || !note.trim()} onClick={() => start(async () => setResult(await clientRespond(projectId, versionId, false, note)))} className={primary}>
              {pending ? "Sending…" : "Send my notes"}
            </button>
            <button onClick={() => setChanging(false)} className={secondary}>Back</button>
          </div>
        </>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button
            disabled={pending}
            onClick={() => confirm("Approve this version? We'll prepare the final files.") && start(async () => setResult(await clientRespond(projectId, versionId, true, "")))}
            className={`${primary} bg-green`}
          >
            {pending ? "Saving…" : "Approve"}
          </button>
          <button disabled={pending} onClick={() => setChanging(true)} className={secondary}>Request changes</button>
        </div>
      )}
      <Feedback result={result} />
    </div>
  );
}
