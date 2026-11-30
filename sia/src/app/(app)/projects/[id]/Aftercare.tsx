"use client";

import { useState, useTransition } from "react";
import { answerCheckin, deliverFile, rateProject, type Result } from "./aftercare-actions";

const field = "w-full rounded-xl border border-line-2 bg-white px-3 text-[15px] font-normal";
const primary = "h-11 rounded-xl bg-blue px-4 text-sm font-semibold text-white disabled:opacity-60";

function Feedback({ result }: { result: Result | null }) {
  if (!result) return null;
  return <p role={result.ok ? "status" : "alert"} className={`text-sm ${result.ok ? "text-green" : "text-red"}`}>{result.message}</p>;
}

// Lead: paste the final download link for one deliverable.
export function DeliverButton({ projectId, deliverableId, approved }: { projectId: string; deliverableId: string; approved: boolean }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-sm font-semibold text-blue hover:underline">
        Deliver final files
      </button>
    );
  return (
    <div className="mt-2 flex flex-col gap-2 rounded-xl bg-paper p-3">
      {!approved && <p className="text-sm text-amber">The client hasn&apos;t approved this yet. Deliver only if that&apos;s agreed.</p>}
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Download link
        <input value={url} onChange={(e) => setUrl(e.target.value)} type="url" placeholder="https://drive.google.com/… or https://we.tl/…" className={`${field} h-11`} />
      </label>
      <div className="flex items-center gap-3">
        <button disabled={pending || !url.trim()} onClick={() => start(async () => setResult(await deliverFile(projectId, deliverableId, url)))} className={primary}>
          {pending ? "Saving…" : "Mark delivered"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="text-sm text-muted">Cancel</button>
      </div>
      <Feedback result={result} />
    </div>
  );
}

// Client: 1-5 stars, a comment, and permission to quote.
export function RateWork({ projectId, current }: { projectId: string; current: { rating: number; comment: string | null; testimonial_ok: boolean } | null }) {
  const [stars, setStars] = useState(current?.rating ?? 0);
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(!current);
  if (!editing && current)
    return (
      <div>
        <p className="text-2xl tracking-widest text-amber" aria-label={`${current.rating} out of 5`}>{"★".repeat(current.rating)}<span className="text-line-2">{"★".repeat(5 - current.rating)}</span></p>
        {current.comment && <p className="mt-2 text-body">“{current.comment}”</p>}
        <button onClick={() => setEditing(true)} className="mt-2 text-sm font-semibold text-blue hover:underline">Change my rating</button>
      </div>
    );
  return (
    <form action={(fd) => start(async () => { const r = await rateProject(projectId, fd); setResult(r); if (r.ok) setEditing(false); })} className="flex flex-col gap-3">
      <fieldset>
        <legend className="mb-1 text-sm font-semibold">How did we do?</legend>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer">
              <input type="radio" name="rating" value={n} checked={stars === n} onChange={() => setStars(n)} className="sr-only" />
              <span aria-label={`${n} star${n > 1 ? "s" : ""}`} className={`block text-4xl leading-none ${n <= stars ? "text-amber" : "text-line-2"}`}>★</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Anything you&apos;d like to say? (optional)
        <textarea name="comment" rows={3} defaultValue={current?.comment ?? ""} className={`${field} py-2`} />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="testimonial_ok" defaultChecked={current?.testimonial_ok ?? false} className="mt-0.5 h-5 w-5" />
        OAZI IMAGERY may quote this on its website and in proposals, with my organisation&apos;s name.
      </label>
      <button disabled={pending || !stars} className={`${primary} self-start`}>{pending ? "Sending…" : "Send rating"}</button>
      <Feedback result={result} />
    </form>
  );
}

// Client (or the lead after a call): the day 30/60/90 results.
export function CheckinForm({ projectId, checkinId, day }: { projectId: string; checkinId: string; day: number }) {
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  if (result?.ok) return <Feedback result={result} />;
  return (
    <form action={(fd) => start(async () => setResult(await answerCheckin(projectId, checkinId, fd)))} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          People reached
          <input name="people_reached" inputMode="numeric" placeholder="1,200" className={`${field} h-11`} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Views
          <input name="views" inputMode="numeric" placeholder="5,400" className={`${field} h-11`} />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        What has changed since day {day === 30 ? "1" : day - 30}?
        <textarea name="outcome" rows={3} placeholder="New funding, partners, sign-ups, policy changes, media coverage…" className={`${field} py-2`} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        A story worth telling (optional)
        <textarea name="story" rows={2} className={`${field} py-2`} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Link to a post, article or report (optional)
        <input name="link" type="url" placeholder="https://" className={`${field} h-11`} />
      </label>
      <button disabled={pending} className={`${primary} self-start`}>{pending ? "Saving…" : "Share results"}</button>
      <Feedback result={result} />
    </form>
  );
}
