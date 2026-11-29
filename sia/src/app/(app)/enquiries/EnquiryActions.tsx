"use client";

import { useState, useTransition } from "react";
import { Icons } from "@/components/icons";
import { confirmCall, declineEnquiry, type ActionResult } from "./actions";

type Props = {
  enquiry: {
    id: string;
    status: string;
    contactName: string;
    email: string;
    phone: string | null;
    whatsapp: boolean;
    confirmedLabel: string | null;
    ownerId: string | null;
    leadId: string | null;
  };
  slots: { iso: string; label: string }[];
  staff: { id: string; name: string; role: string }[];
};

const ROLE: Record<string, string> = { admin: "Admin", team_lead: "Team lead", member: "Member" };

export function EnquiryActions({ enquiry: e, slots, staff }: Props) {
  const firstName = e.contactName.split(" ")[0];
  const defaultOwner = e.ownerId ?? staff.find((s) => s.role === "admin")?.id ?? "";
  const defaultLead = e.leadId ?? staff.find((s) => s.role === "team_lead")?.id ?? "";
  const [slot, setSlot] = useState(slots[0]?.iso ?? "");
  const [owner, setOwner] = useState(defaultOwner);
  const [lead, setLead] = useState(defaultLead);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  const booked = e.status === "call_booked";

  const confirm = () =>
    start(async () => {
      setResult(await confirmCall({ enquiryId: e.id, callAt: slot, ownerId: owner || null, leadId: lead || null }));
    });
  const decline = () =>
    start(async () => {
      setResult(await declineEnquiry(e.id, reason));
    });

  const wa = e.phone ? `https://wa.me/${e.phone.replace(/\D/g, "")}` : null;

  return (
    <div className="mt-6 flex flex-col gap-4">
      {booked && e.confirmedLabel && (
        <p className="rounded-xl bg-green-tint px-4 py-3 text-sm font-medium text-green">
          Discovery call booked for {e.confirmedLabel}. You can move it below.
        </p>
      )}

      <fieldset>
        <legend className="mb-3 font-semibold">{booked ? "Move the discovery call" : "Book the discovery call"}</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {slots.map((s) => (
            <button
              type="button"
              key={s.iso}
              onClick={() => setSlot(s.iso)}
              aria-pressed={slot === s.iso}
              className={`rounded-xl border px-3 py-3 text-sm font-semibold ${slot === s.iso ? "border-blue bg-blue-tint text-blue-deep" : "border-line-2 bg-white hover:border-ink"}`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm text-muted">
          Owner
          <select value={owner} onChange={(ev) => setOwner(ev.target.value)} className="h-12 rounded-xl border border-line-2 bg-white px-3 text-ink">
            <option value="">Not assigned</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({ROLE[s.role]})
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm text-muted">
          Team lead
          <select value={lead} onChange={(ev) => setLead(ev.target.value)} className="h-12 rounded-xl border border-line-2 bg-white px-3 text-ink">
            <option value="">Not assigned</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({ROLE[s.role]})
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          onClick={confirm}
          disabled={pending || !slot}
          className="inline-flex h-12 items-center gap-2 rounded-xl bg-blue px-5 font-semibold text-white disabled:opacity-60"
        >
          <Icons.send width={18} height={18} />
          {pending ? "Saving…" : booked ? "Update call and assignment" : "Confirm call and invite client"}
        </button>
        <a href={`mailto:${e.email}`} className="inline-flex h-12 items-center gap-2 rounded-xl border border-line-2 bg-white px-4 font-semibold">
          <Icons.mail width={18} height={18} /> Reply by email
        </a>
        {wa && (
          <a href={wa} target="_blank" rel="noopener" className="inline-flex h-12 items-center gap-2 rounded-xl border border-line-2 bg-white px-4 font-semibold">
            <Icons.whatsapp width={18} height={18} /> WhatsApp
          </a>
        )}
        <button
          onClick={() => setDeclining((d) => !d)}
          aria-expanded={declining}
          className="ml-auto inline-flex h-12 items-center rounded-xl border border-line-2 bg-white px-4 font-semibold"
        >
          Decline politely
        </button>
      </div>

      {declining && (
        <div className="flex flex-col gap-2 rounded-2xl border border-line bg-paper p-4">
          <label className="text-sm font-semibold" htmlFor="reason">
            Reason (kept in SIA, not sent to {firstName})
          </label>
          <input
            id="reason"
            value={reason}
            onChange={(ev) => setReason(ev.target.value)}
            placeholder="For example: outside our scope for now"
            className="h-11 rounded-xl border border-line-2 bg-white px-3"
          />
          <button onClick={decline} disabled={pending} className="self-start rounded-xl bg-ink px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
            Close this enquiry
          </button>
        </div>
      )}

      {result && (
        <p role="status" className={`rounded-xl px-4 py-3 text-sm font-medium ${result.ok ? "bg-green-tint text-green" : "bg-red-tint text-red"}`}>
          {result.message}
        </p>
      )}

      {!booked && (
        <p className="flex gap-2 rounded-xl bg-blue-tint px-4 py-3 text-sm text-blue-deep">
          <Icons.bolt width={16} height={16} className="mt-0.5 shrink-0" />
          <span>
            Confirming sends {firstName} a calendar invite and a SIA invitation, and moves this enquiry to <strong>Discovery call</strong> in the
            pipeline.
          </span>
        </p>
      )}
    </div>
  );
}
