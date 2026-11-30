"use client";

import Link from "next/link";
import { useOptimistic, useRef, useState, useTransition, type ReactNode } from "react";
import {
  addCost, addDeliverable, addMember, addShoot, addTask, deleteCost, deleteDeliverable, deleteTask,
  removeMember, setDeliverableStatus, setShootStatus, setTaskDone, type Result,
} from "./production-actions";
import { briefEditor } from "../../jobs/actions";
import { JOB_LABEL } from "../../jobs/status";
import { DeliverButton } from "./Aftercare";

// The production workspace on a project page. Leads and admins plan; anyone
// on the crew ticks tasks, which works one-handed on a phone on set.

export type Deliverable = { id: string; title: string; format: string | null; due_on: string | null; status: string; final_url?: string | null };
export type Shoot = { id: string; title: string; starts_at: string; location: string | null; notes: string | null; status: string };
export type Task = { id: string; title: string; assignee_id: string | null; due_on: string | null; done_at: string | null; shoot_id: string | null };
export type Cost = { id: string; label: string; category: string; amount_kobo: number; spent_on: string; logged_by_name: string | null };
export type Member = { id: string; full_name: string; role: string };

export const DELIVERABLE_LABEL: Record<string, string> = {
  planned: "Planned", shooting: "Shooting", editing: "Editing", in_review: "In review", approved: "Approved", delivered: "Delivered",
};
const COST_CATEGORIES = ["transport", "equipment", "crew", "location", "food", "accommodation", "other"];

const field = "h-11 w-full rounded-xl border border-line-2 bg-white px-3 text-[15px] font-normal";
const primary = "h-11 rounded-xl bg-blue px-4 text-sm font-semibold text-white disabled:opacity-60";
const quiet = "text-sm font-semibold text-blue underline-offset-2 hover:underline disabled:opacity-50";

const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-NG", { maximumFractionDigits: 2 })}`;
const share = (part: number, whole: number) => {
  const p = (part / whole) * 100;
  return `${p < 10 ? p.toFixed(1) : Math.round(p)}%`;
};

function useAction() {
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const go = (fn: () => Promise<Result>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      setResult(r);
      if (r.ok) after?.();
    });
  const message = result && !result.ok ? <p role="alert" className="text-sm text-red">{result.message}</p> : null;
  return { pending, go, message };
}

// A small "+ Add" disclosure holding a form.
function AddForm({ label, submit, children, action }: { label: string; submit: string; children: ReactNode; action: (fd: FormData) => Promise<Result> }) {
  const [open, setOpen] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const { pending, go, message } = useAction();
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={`mt-3 ${quiet}`}>
        + {label}
      </button>
    );
  return (
    <form
      ref={form}
      action={(fd) => go(() => action(fd), () => { form.current?.reset(); setOpen(false); })}
      className="mt-4 flex flex-col gap-3 rounded-xl bg-paper p-4"
    >
      {children}
      <div className="flex items-center gap-3">
        <button disabled={pending} className={primary}>{pending ? "Saving…" : submit}</button>
        <button type="button" onClick={() => setOpen(false)} className="text-sm text-muted">Cancel</button>
      </div>
      {message}
    </form>
  );
}

function Label({ text, children }: { text: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-semibold">
      {text}
      {children}
    </label>
  );
}

// ------------------------------------------------------------ deliverables
export type JobSummary = { id: string; deliverable_id: string; status: string; editor_name: string | null };

export function Deliverables({ projectId, items, canPlan, jobs = [], team = [] }: {
  projectId: string; items: Deliverable[]; canPlan: boolean; jobs?: JobSummary[]; team?: Member[];
}) {
  const { pending, go, message } = useAction();
  const [briefing, setBriefing] = useState<string | null>(null);
  return (
    <div>
      {items.length ? (
        <ul className="flex flex-col divide-y divide-line">
          {items.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div className="min-w-0">
                <div className="font-semibold">{d.title}</div>
                <div className="text-sm text-muted">{[d.format, d.due_on && `due ${day(d.due_on)}`].filter(Boolean).join(" · ") || " "}</div>
                {(() => {
                  const job = jobs.find((j) => j.deliverable_id === d.id);
                  if (job)
                    return (
                      <Link href={`/jobs/${job.id}`} className="text-sm font-semibold text-blue hover:underline">
                        Edit: {JOB_LABEL[job.status] ?? job.status}{job.editor_name ? ` · ${job.editor_name}` : ""} →
                      </Link>
                    );
                  if (canPlan && d.status !== "delivered")
                    return (
                      <button type="button" onClick={() => setBriefing(briefing === d.id ? null : d.id)} className={quiet}>
                        Brief an editor
                      </button>
                    );
                  return null;
                })()}
                {briefing === d.id && <BriefForm projectId={projectId} deliverableId={d.id} team={team} onDone={() => setBriefing(null)} />}
                {d.final_url ? (
                  <a href={d.final_url} target="_blank" rel="noopener noreferrer" className="block text-sm font-semibold text-green hover:underline">
                    Final files ↗
                  </a>
                ) : (
                  canPlan && <div><DeliverButton projectId={projectId} deliverableId={d.id} approved={d.status === "approved"} /></div>
                )}
              </div>
              {canPlan ? (
                <div className="flex items-center gap-2">
                  <select
                    aria-label={`Status of ${d.title}`}
                    value={d.status}
                    disabled={pending}
                    onChange={(e) => go(() => setDeliverableStatus(projectId, d.id, e.target.value))}
                    className="h-9 rounded-lg border border-line-2 bg-white px-2 text-sm"
                  >
                    {Object.entries(DELIVERABLE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                  <button aria-label={`Remove ${d.title}`} disabled={pending} onClick={() => confirm(`Remove “${d.title}”?`) && go(() => deleteDeliverable(projectId, d.id))} className="px-1 text-muted hover:text-red">×</button>
                </div>
              ) : (
                <StatusTag status={d.status} />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl bg-paper p-4 text-sm text-muted">No deliverables yet.{canPlan ? " Start from the agreed proposal." : ""}</p>
      )}
      {message}
      {canPlan && (
        <AddForm label="Add deliverable" submit="Add" action={(fd) => addDeliverable(projectId, fd)}>
          <Label text="Deliverable"><input name="title" required placeholder="Main documentary" className={field} /></Label>
          <div className="grid grid-cols-2 gap-3">
            <Label text="Format"><input name="format" placeholder="6 min, 16:9" className={field} /></Label>
            <Label text="Due"><input name="due_on" type="date" className={field} /></Label>
          </div>
        </AddForm>
      )}
    </div>
  );
}

function BriefForm({ projectId, deliverableId, team, onDone }: { projectId: string; deliverableId: string; team: Member[]; onDone: () => void }) {
  const { pending, go, message } = useAction();
  const editors = [...team].sort((a, b) => (a.role === "editor" ? -1 : 0) - (b.role === "editor" ? -1 : 0));
  if (!editors.length) return <p className="mt-2 text-sm text-muted">Add an editor to the team first.</p>;
  return (
    <form action={(fd) => go(() => briefEditor(projectId, deliverableId, fd), onDone)} className="mt-3 flex flex-col gap-3 rounded-xl bg-paper p-4">
      <Label text="Editor">
        <select name="editor_id" required className={field} defaultValue={editors[0]?.id}>
          {editors.map((m) => <option key={m.id} value={m.id}>{m.full_name}{m.role === "editor" ? " (partner editor)" : ""}</option>)}
        </select>
      </Label>
      <Label text="Brief"><textarea name="brief" required rows={4} placeholder="Length, tone, story, must-have shots, music, captions" className={`${field} h-auto py-2`} /></Label>
      <Label text="Footage link"><input name="footage_url" type="url" placeholder="https://drive.google.com/…" className={field} /></Label>
      <Label text="First cut due"><input name="due_on" type="date" className={field} /></Label>
      <div className="flex items-center gap-3">
        <button disabled={pending} className={primary}>{pending ? "Sending…" : "Brief and notify"}</button>
        <button type="button" onClick={onDone} className="text-sm text-muted">Cancel</button>
      </div>
      {message}
    </form>
  );
}

export function StatusTag({ status }: { status: string }) {
  const tone = status === "delivered" || status === "approved" ? "bg-green-tint text-green" : status === "planned" ? "bg-line text-muted" : "bg-blue-tint text-blue";
  return <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>{DELIVERABLE_LABEL[status] ?? status}</span>;
}

// ------------------------------------------------------------ shoots
export function Shoots({ projectId, items, canPlan }: { projectId: string; items: Shoot[]; canPlan: boolean }) {
  const { pending, go, message } = useAction();
  return (
    <div>
      {items.length ? (
        <ul className="flex flex-col gap-3">
          {items.map((s) => (
            <li key={s.id} className={`rounded-xl border border-line p-3 ${s.status === "cancelled" ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-semibold">{s.title}{s.status === "cancelled" ? " · cancelled" : s.status === "done" ? " · done" : ""}</div>
                  <div className="text-sm text-body">{when(s.starts_at)}{s.location ? ` · ${s.location}` : ""}</div>
                  {s.notes && <p className="mt-1 whitespace-pre-line text-sm text-muted">{s.notes}</p>}
                </div>
                {canPlan && s.status === "planned" && (
                  <div className="flex gap-3">
                    <button disabled={pending} onClick={() => go(() => setShootStatus(projectId, s.id, "done"))} className={quiet}>Mark done</button>
                    <button disabled={pending} onClick={() => confirm("Cancel this shoot day? The crew and client are emailed.") && go(() => setShootStatus(projectId, s.id, "cancelled"))} className="text-sm text-muted hover:text-red">Cancel</button>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl bg-paper p-4 text-sm text-muted">No shoot days booked yet.</p>
      )}
      {message}
      {canPlan && (
        <AddForm label="Book a shoot day" submit="Book and notify" action={(fd) => addShoot(projectId, fd)}>
          <Label text="Name"><input name="title" placeholder="Day 1: farm visits" className={field} /></Label>
          <div className="grid grid-cols-2 gap-3">
            <Label text="Date"><input name="date" type="date" required className={field} /></Label>
            <Label text="Call time (WAT)"><input name="time" type="time" defaultValue="07:00" className={field} /></Label>
          </div>
          <Label text="Location"><input name="location" placeholder="Ogwashi-Uku, Delta" className={field} /></Label>
          <Label text="Notes for the crew and client"><textarea name="notes" rows={2} className={`${field} h-auto py-2`} /></Label>
        </AddForm>
      )}
    </div>
  );
}

// ------------------------------------------------------------ tasks
export function Tasks({ projectId, items, team, shoots, canPlan, me }: {
  projectId: string; items: Task[]; team: Member[]; shoots: Shoot[]; canPlan: boolean; me: string;
}) {
  const { pending, go, message } = useAction();
  const [mine, setMine] = useState(false);
  // Show a tick the moment it's tapped, while the save runs.
  const [optimistic, setOptimistic] = useOptimistic(items, (list: Task[], change: { id: string; done: boolean }) =>
    list.map((t) => (t.id === change.id ? { ...t, done_at: change.done ? new Date().toISOString() : null } : t)),
  );
  const [, startTick] = useTransition();
  const tick = (id: string, done: boolean) =>
    startTick(async () => {
      setOptimistic({ id, done });
      await setTaskDone(projectId, id, done);
    });
  const name = (id: string | null) => team.find((m) => m.id === id)?.full_name ?? null;
  const shown = optimistic.filter((t) => !mine || t.assignee_id === me);
  const open = shown.filter((t) => !t.done_at);
  const done = shown.filter((t) => t.done_at);
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2 text-sm">
        <span className="text-muted">{optimistic.filter((t) => t.done_at).length} of {items.length} done</span>
        <label className="flex items-center gap-2 font-semibold">
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} className="h-4 w-4" /> Only mine
        </label>
      </div>
      {shown.length ? (
        <ul className="flex flex-col">
          {[...open, ...done].map((t) => (
            <li key={t.id} className="flex items-center gap-3 border-b border-line py-1 last:border-0">
              <label className="flex min-h-12 flex-1 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={Boolean(t.done_at)}
                  onChange={(e) => tick(t.id, e.target.checked)}
                  className="h-6 w-6 shrink-0 accent-[var(--color-blue)]"
                />
                <span className="min-w-0">
                  <span className={`block text-[15px] ${t.done_at ? "text-muted line-through" : "font-semibold"}`}>{t.title}</span>
                  <span className="block text-xs text-muted">
                    {[name(t.assignee_id), t.due_on && `due ${day(t.due_on)}`, shoots.find((s) => s.id === t.shoot_id)?.title].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </label>
              {canPlan && (
                <button aria-label={`Remove ${t.title}`} disabled={pending} onClick={() => confirm(`Remove “${t.title}”?`) && go(() => deleteTask(projectId, t.id))} className="px-2 text-muted hover:text-red">×</button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl bg-paper p-4 text-sm text-muted">{mine ? "Nothing assigned to you." : "No tasks yet."}</p>
      )}
      {message}
      {canPlan && (
        <AddForm label="Add task" submit="Add" action={(fd) => addTask(projectId, fd)}>
          <Label text="Task"><input name="title" required placeholder="Charge batteries and format cards" className={field} /></Label>
          <div className="grid grid-cols-2 gap-3">
            <Label text="Who">
              <select name="assignee_id" className={field} defaultValue="">
                <option value="">Anyone</option>
                {team.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
              </select>
            </Label>
            <Label text="Due"><input name="due_on" type="date" className={field} /></Label>
          </div>
          {shoots.length > 0 && (
            <Label text="For shoot day">
              <select name="shoot_id" className={field} defaultValue="">
                <option value="">Not tied to a day</option>
                {shoots.filter((s) => s.status === "planned").map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
              </select>
            </Label>
          )}
        </AddForm>
      )}
    </div>
  );
}

// ------------------------------------------------------------ costs (lead and admin only)
export function Costs({ projectId, items, fee, shoots }: { projectId: string; items: Cost[]; fee: number | null; shoots: Shoot[] }) {
  const { pending, go, message } = useAction();
  const total = items.reduce((s, c) => s + c.amount_kobo, 0);
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-2xl font-bold tracking-tight">{naira(total)}</div>
        {fee ? <div className="text-sm text-muted">{share(total, fee)} of the {naira(fee)} fee</div> : null}
      </div>
      {items.length > 0 && (
        <ul className="flex flex-col divide-y divide-line text-[15px]">
          {items.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 py-2">
              <span className="min-w-0">
                <span className="block font-semibold">{c.label}</span>
                <span className="block text-xs capitalize text-muted">{c.category} · {day(c.spent_on)}{c.logged_by_name ? ` · ${c.logged_by_name}` : ""}</span>
              </span>
              <span className="flex items-center gap-2 font-semibold">
                {naira(c.amount_kobo)}
                <button aria-label={`Remove ${c.label}`} disabled={pending} onClick={() => confirm(`Remove “${c.label}”?`) && go(() => deleteCost(projectId, c.id))} className="px-1 font-normal text-muted hover:text-red">×</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {message}
      <AddForm label="Log a cost" submit="Log cost" action={(fd) => addCost(projectId, fd)}>
        <Label text="What for"><input name="label" required placeholder="Van hire, Asaba to Ogwashi-Uku" className={field} /></Label>
        <div className="grid grid-cols-2 gap-3">
          <Label text="Amount (₦)"><input name="amount" required inputMode="decimal" placeholder="45,000" className={field} /></Label>
          <Label text="Type">
            <select name="category" className={`${field} capitalize`} defaultValue="transport">
              {COST_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Label text="Date"><input name="spent_on" type="date" className={field} /></Label>
          {shoots.length > 0 && (
            <Label text="Shoot day">
              <select name="shoot_id" className={field} defaultValue="">
                <option value="">None</option>
                {shoots.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
              </select>
            </Label>
          )}
        </div>
      </AddForm>
    </div>
  );
}

// ------------------------------------------------------------ team
export function TeamEditor({ projectId, team, people, isAdmin }: {
  projectId: string; team: Member[]; people: { id: string; full_name: string; role: string; title: string | null }[]; isAdmin: boolean;
}) {
  const { pending, go, message } = useAction();
  const [choice, setChoice] = useState("");
  const free = people.filter((p) => !team.some((m) => m.id === p.id));
  const chosen = people.find((p) => p.id === choice);
  return (
    <div>
      <ul className="flex flex-col gap-1">
        {team.map((m) => (
          <li key={m.id} className="flex items-center justify-between gap-2 py-1.5">
            <span>
              <span className="font-semibold">{m.full_name}</span> <span className="text-sm capitalize text-muted">· {m.role}</span>
            </span>
            {(m.role !== "lead" || isAdmin) && (
              <button disabled={pending} onClick={() => confirm(`Remove ${m.full_name} from this project?`) && go(() => removeMember(projectId, m.id))} className="text-sm text-muted hover:text-red">Remove</button>
            )}
          </li>
        ))}
      </ul>
      {message}
      {free.length > 0 && (
        <AddForm label="Add to team" submit="Add" action={(fd) => addMember(projectId, fd)}>
          <Label text="Person">
            <select name="person_id" required value={choice} onChange={(e) => setChoice(e.target.value)} className={field}>
              <option value="">Choose…</option>
              {free.map((p) => <option key={p.id} value={p.id}>{p.full_name}{p.role === "editor" ? " (partner editor)" : p.title ? ` · ${p.title}` : ""}</option>)}
            </select>
          </Label>
          {chosen?.role === "editor" ? (
            <input type="hidden" name="role" value="editor" />
          ) : (
            <Label text="Role">
              <select name="role" className={field} defaultValue="member">
                <option value="member">Crew member</option>
                {isAdmin && <option value="lead">Project lead (replaces the current lead)</option>}
              </select>
            </Label>
          )}
        </AddForm>
      )}
    </div>
  );
}
