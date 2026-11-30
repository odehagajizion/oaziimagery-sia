// The emails SIA sends, one per outbox template. Each looks up what it needs
// (titles, amounts, times) with the service client and returns the subject,
// a short HTML email and a plain-text version.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

export type Outbox = {
  id: string;
  template: string;
  to_email: string | null;
  to_person: string | null;
  payload: Record<string, unknown>;
};

export type Email = { subject: string; heading: string; lines: string[]; button?: { label: string; path: string } };

const STAGES = ["Enquiry", "Discovery call", "Proposal", "Contracted", "In production", "Review", "Delivered", "Aftercare"];
const TZ = "Africa/Lagos";

const when = (iso: unknown) =>
  typeof iso === "string"
    ? new Date(iso).toLocaleString("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hour12: false }) + " (WAT)"
    : "";
const naira = (kobo: unknown) => `₦${(Number(kobo ?? 0) / 100).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

async function one<T>(db: SupabaseClient, table: string, cols: string, id: unknown): Promise<T | null> {
  if (typeof id !== "string") return null;
  const { data } = await db.from(table).select(cols).eq("id", id).maybeSingle();
  return (data as T) ?? null;
}

type Project = { id: string; title: string; stage: number };

export async function render(db: SupabaseClient, m: Outbox): Promise<Email | null> {
  const p = m.payload ?? {};
  const project = await one<Project>(db, "projects", "id, title, stage", p.project_id);
  const title = project?.title || str(p.title) || "your project";
  const projectPath = project ? `/projects/${project.id}` : "/";

  switch (m.template) {
    case "booking_confirmation":
      return {
        subject: "We've received your enquiry",
        heading: `Thank you, ${str(p.name) || "and welcome"}`,
        lines: [
          "We've received your enquiry and will confirm your discovery call shortly.",
          p.requested_call ? `You asked for: ${str(p.requested_call)}.` : "",
          "If anything changes, just reply to this email.",
        ],
      };
    case "new_enquiry_alert":
      return {
        subject: `New enquiry: ${str(p.organisation) || str(p.name)}`,
        heading: "A new enquiry came in",
        lines: [`${str(p.name)}${p.organisation ? ` from ${str(p.organisation)}` : ""} sent an enquiry through the website.`],
        button: { label: "Open the enquiry", path: `/enquiries/${str(p.enquiry_id)}` },
      };
    case "call_confirmed":
      return {
        subject: "Your discovery call is confirmed",
        heading: "Your discovery call is confirmed",
        lines: [`We'll speak on ${when(p.call_at)}.`, "We'll use the call to understand your goals, audience and timeline."],
        button: { label: "Open your project", path: projectPath },
      };
    case "client_invite":
      return {
        subject: "Your OAZI IMAGERY client space",
        heading: `Welcome, ${str(p.name)}`,
        lines: [
          "Your project now has its own space at OAZI IMAGERY. You'll review your proposal, sign your agreement, pay invoices and follow progress there.",
          "To sign in, enter this email address and we'll send you a 6-digit code. There's no password to remember.",
        ],
        button: { label: "Open your client space", path: "/sign-in" },
      };
    case "stage_update": {
      const to = Number(p.to);
      return {
        subject: `${title}: now ${STAGES[to] ?? "updated"}`,
        heading: `${title} has moved to ${STAGES[to] ?? "the next stage"}`,
        lines: [`Your project is now at stage ${to + 1} of 8: ${STAGES[to] ?? ""}.`],
        button: { label: "See your project", path: projectPath },
      };
    }
    case "proposal_sent":
      return {
        subject: `Your proposal is ready: ${str(p.title) || title}`,
        heading: "Your proposal is ready to review",
        lines: [`Proposal ${str(p.reference)} is ready. You can accept it or ask for changes in one tap.`],
        button: { label: "Review the proposal", path: projectPath },
      };
    case "proposal_accepted":
      return {
        subject: `Proposal ${str(p.reference)} accepted`,
        heading: "The client accepted the proposal",
        lines: [`${title}: prepare the service agreement next.`],
        button: { label: "Open the project", path: projectPath },
      };
    case "proposal_changes_requested":
      return {
        subject: `Changes requested on ${str(p.reference)}`,
        heading: "The client asked for changes",
        lines: [`${title}.`, p.note ? `They wrote: “${str(p.note)}”` : ""],
        button: { label: "Open the proposal", path: `/proposals/${str(p.proposal_id)}` },
      };
    case "contract_sent":
      return {
        subject: `Your service agreement is ready to sign (${str(p.reference)})`,
        heading: "Your service agreement is ready to sign",
        lines: [`${title}: we've signed agreement ${str(p.reference)}. Please read it and sign on any device.`],
        button: { label: "Read and sign", path: `/agreements/${str(p.contract_id)}` },
      };
    case "contract_signed":
      return {
        subject: `Agreement ${str(p.reference)} is fully signed`,
        heading: "The agreement is signed by both parties",
        lines: ["A copy of the signed agreement is ready to download.", p.invoice_id ? "The deposit invoice follows in a separate email." : ""],
        button: { label: "View the agreement", path: `/agreements/${str(p.contract_id)}` },
      };
    case "invoice_sent": {
      const inv = await one<{ reference: string; label: string; amount_kobo: number; due_label: string | null }>(
        db, "invoices", "reference, label, amount_kobo, due_label", p.invoice_id);
      if (!inv) return null;
      return {
        subject: `Invoice ${inv.reference}: ${naira(inv.amount_kobo)}`,
        heading: `${inv.label}: ${naira(inv.amount_kobo)}`,
        lines: [`Invoice ${inv.reference}${inv.due_label ? `, due ${inv.due_label}` : ""}.`, "Pay by card, bank transfer or USSD through Paystack."],
        button: { label: "View and pay", path: `/invoices/${str(p.invoice_id)}` },
      };
    }
    case "payment_receipt":
      return {
        subject: `Payment received: ${str(p.reference)}`,
        heading: "Thank you, we've received your payment",
        lines: [`${naira(p.amount_kobo)} for invoice ${str(p.reference)}.`],
        button: { label: "View your receipt", path: `/invoices/${str(p.invoice_id)}` },
      };
    case "payment_alert":
      return {
        subject: `Payment in: ${naira(p.amount_kobo)} (${str(p.reference)})`,
        heading: "A payment came in",
        lines: [`${naira(p.amount_kobo)} for invoice ${str(p.reference)}.`],
        button: { label: "Open the invoice", path: `/invoices/${str(p.invoice_id)}` },
      };
    case "added_to_project":
      return {
        subject: `You're on ${title}`,
        heading: `You've been added to ${title}`,
        lines: [`Your role: ${str(p.role) === "lead" ? "project lead" : str(p.role)}.`],
        button: { label: "Open the project", path: projectPath },
      };
    case "task_assigned": {
      const t = await one<{ title: string; due_on: string | null }>(db, "tasks", "title, due_on", p.task_id);
      if (!t) return null;
      return {
        subject: `New task: ${t.title}`,
        heading: t.title,
        lines: [`${title}${t.due_on ? `, due ${new Date(t.due_on).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}` : ""}.`],
        button: { label: "Open the project", path: projectPath },
      };
    }
    case "shoot_scheduled":
    case "shoot_updated":
    case "shoot_cancelled": {
      const s = await one<{ title: string; starts_at: string; location: string | null; notes: string | null }>(
        db, "shoots", "title, starts_at, location, notes", p.shoot_id);
      if (!s) return null;
      const verb = m.template === "shoot_scheduled" ? "Shoot day booked" : m.template === "shoot_updated" ? "Shoot day changed" : "Shoot day cancelled";
      return {
        subject: `${verb}: ${title}, ${new Date(s.starts_at).toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "short" })}`,
        heading: `${verb}: ${s.title}`,
        lines: m.template === "shoot_cancelled"
          ? [`${title}: ${s.title} on ${when(s.starts_at)} is cancelled.`]
          : [`${title}.`, `When: ${when(s.starts_at)}`, s.location ? `Where: ${s.location}` : "", s.notes ?? ""],
        button: { label: "Open the project", path: projectPath },
      };
    }
    case "edit_brief": {
      const j = await one<{ brief: string; due_on: string | null; deliverables: { title: string } | null }>(
        db, "edit_jobs", "brief, due_on, deliverables(title)", p.job_id);
      if (!j) return null;
      return {
        subject: `New edit: ${j.deliverables?.title ?? "deliverable"} for ${title}`,
        heading: `You're editing ${j.deliverables?.title ?? "a deliverable"}`,
        lines: [`${title}${j.due_on ? `, first cut due ${new Date(j.due_on).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}` : ""}.`,
          "The brief and footage link are on the job page. Send your review link there when the cut is ready."],
        button: { label: "Open the job", path: `/jobs/${str(p.job_id)}` },
      };
    }
    case "version_submitted":
    case "review_ready":
    case "version_changes":
    case "version_approved": {
      const v = await one<{ number: number; edit_jobs: { deliverables: { title: string } | null } | null }>(
        db, "versions", "number, edit_jobs(deliverables(title))", p.version_id);
      if (!v) return null;
      const what = `${v.edit_jobs?.deliverables?.title ?? "Cut"} v${v.number}`;
      const fromClient = p.from === "client";
      if (m.template === "version_submitted")
        return {
          subject: `${what} is ready to review`,
          heading: `${what} is ready for you`,
          lines: [`${title}: watch it, then send it to the client or back to the editor with notes.`],
          button: { label: "Review the cut", path: `/jobs/${str(p.job_id)}` },
        };
      if (m.template === "review_ready")
        return {
          subject: `Ready for your review: ${what}`,
          heading: `${what} is ready for your review`,
          lines: [`${title}. Watch it, then approve it or tell us what to change, in one tap.`],
          button: { label: "Review now", path: projectPath },
        };
      if (m.template === "version_changes")
        return {
          subject: `Changes requested: ${what}`,
          heading: fromClient ? `The client asked for changes to ${what}` : `Notes on ${what}`,
          lines: [`${title}. The notes are on the job page.`],
          button: { label: "Read the notes", path: `/jobs/${str(p.job_id)}` },
        };
      return {
        subject: `Approved: ${what}`,
        heading: `The client approved ${what}`,
        lines: [`${title}. Well done.`],
        button: { label: "Open the job", path: `/jobs/${str(p.job_id)}` },
      };
    }
    case "files_ready":
      return {
        subject: `Your files are ready: ${title}`,
        heading: "Your final files are ready",
        lines: [`Everything for ${title} is delivered. Download your files from your project page.`,
          "When you have a moment, tell us how we did. It takes one minute."],
        button: { label: "Download your files", path: projectPath },
      };
    case "feedback_received":
      return {
        subject: `${"★".repeat(Number(p.rating) || 0)} rating for ${title}`,
        heading: `The client rated ${title} ${Number(p.rating)} out of 5`,
        lines: ["Read their comment on the project's impact page."],
        button: { label: "See the impact page", path: `${projectPath}/impact` },
      };
    case "impact_checkin":
      return {
        subject: `Day ${str(p.day)}: how is ${title} doing?`,
        heading: `It's been ${str(p.day)} days. How is the film doing?`,
        lines: [`Tell us how many people ${title} has reached, any views you know of, and what has changed since. Two minutes is plenty.`,
          "We use this for your impact report, and it helps us make the next one better."],
        button: { label: "Share the results", path: projectPath },
      };
    case "impact_answered":
      return {
        subject: `Impact update (day ${str(p.day)}): ${title}`,
        heading: `The client shared their day ${str(p.day)} results`,
        lines: [`${title}.`],
        button: { label: "See the impact report", path: `${projectPath}/impact` },
      };
    case "test_email":
      return {
        subject: "SIA email test",
        heading: "Emails from SIA are working",
        lines: ["This is a test message. If it reached your inbox (not spam), clients will get their proposals, agreements and invoices the same way."],
        button: { label: "Open SIA", path: "/" },
      };
    default:
      return null;
  }
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function toHtml(e: Email, appUrl: string) {
  const lines = e.lines.filter(Boolean).map((l) => `<p style="margin:0 0 12px;font-size:16px;line-height:1.55;color:#3a3d40">${esc(l)}</p>`).join("");
  const button = e.button
    ? `<p style="margin:24px 0 8px"><a href="${esc(appUrl + e.button.path)}" style="display:inline-block;background:#16429B;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:12px">${esc(e.button.label)}</a></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#f4f3ef;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px">
<tr><td style="padding:24px 28px 0;font-size:13px;font-weight:700;letter-spacing:.14em;color:#12367F">OAZI IMAGERY</td></tr>
<tr><td style="padding:12px 28px 28px">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#2B2D2F">${esc(e.heading)}</h1>
${lines}${button}
</td></tr></table>
<p style="max-width:560px;margin:16px auto 0;font-size:12px;color:#7a7d80">OAZI IMAGERY · Part of OAZI GROUP. You get this email because of your work with us.</p>
</td></tr></table></body></html>`;
}

export function toText(e: Email, appUrl: string) {
  return [e.heading, "", ...e.lines.filter(Boolean), e.button ? `\n${e.button.label}: ${appUrl}${e.button.path}` : "", "\nOAZI IMAGERY"].join("\n");
}
