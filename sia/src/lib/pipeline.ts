import { STAGES } from "@/lib/format";

export type ProposalStatus = "draft" | "sent" | "accepted" | "declined" | "withdrawn";

export type Proposal = {
  id: string;
  reference: string;
  project_id: string;
  version: number;
  status: ProposalStatus;
  title: string;
  summary: string | null;
  deliverables: string[];
  shoot_days: number | null;
  shoot_location: string | null;
  fee_kobo: number | null;
  deposit_percent: number;
  valid_until: string | null;
  sent_at: string | null;
  first_viewed_at: string | null;
  view_count: number;
  responded_at: string | null;
  client_note: string | null;
};

export type BoardProject = {
  id: string;
  title: string;
  stage: number;
  org: string;
  leadName: string | null;
  fee: number | null;
  agreementSigned: boolean;
  depositPaid: boolean;
  proposal: Pick<Proposal, "id" | "status" | "view_count"> | null;
};

// The small status badge on a pipeline card, as in the pipeline design.
export function cardBadge(p: BoardProject): { label: string; tone: "blue" | "green" | "amber" | "grey" } | null {
  if (p.stage === 3 && !p.depositPaid) return { label: "Deposit due", tone: "amber" };
  if (p.stage <= 2 && p.proposal) {
    const s = p.proposal.status;
    if (s === "draft") return { label: "Draft", tone: "grey" };
    if (s === "sent") return p.proposal.view_count > 0 ? { label: `Viewed ${p.proposal.view_count}×`, tone: "blue" } : { label: "Sent", tone: "blue" };
    if (s === "accepted") return p.agreementSigned ? { label: "Signed", tone: "green" } : { label: "Accepted", tone: "green" };
    if (s === "declined") return { label: "Changes asked", tone: "amber" };
  }
  if (p.stage === 6) return { label: "Delivered", tone: "green" };
  return null;
}

// What has to be true before a project can move on, in plain words.
export function nextStep(p: BoardProject): { to: number; ok: boolean; message: string; gate?: 1 | 2 } | null {
  const to = p.stage + 1;
  if (to > 7) return null;
  const name = STAGES[to];
  if (to === 3 && !p.agreementSigned) {
    return { to, ok: false, gate: 1, message: `Gate 1: ${p.title} can move to Contracted only once the agreement is fully signed.` };
  }
  if (to === 4 && !p.depositPaid) {
    return { to, ok: false, gate: 2, message: `Gate 2: ${p.title} can move to In production only once the deposit is paid.` };
  }
  if (to === 2 && (!p.proposal || p.proposal.status === "draft")) {
    return { to, ok: false, message: `${p.title} moves to Proposal when its proposal is sent to the client.` };
  }
  const extra = to === 3 ? " It can only move to In production once the deposit is paid." : "";
  return { to, ok: true, message: `${p.title} can move to ${name}.${extra}` };
}

// "4,800,000" or "₦4.8m" → kobo. Returns null for empty or invalid input.
export function parseNaira(input: string): number | null {
  const s = input.trim().toLowerCase().replace(/[₦,\s]/g, "");
  if (!s) return null;
  const m = s.match(/^(\d+(?:\.\d+)?)(k|m)?$/);
  if (!m) return null;
  const n = Number(m[1]) * (m[2] === "m" ? 1_000_000 : m[2] === "k" ? 1_000 : 1);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

export function nairaFull(kobo: number | null | undefined) {
  if (kobo == null) return "";
  return `₦${(kobo / 100).toLocaleString("en-NG", { maximumFractionDigits: 2 })}`;
}

export const PROPOSAL_LABEL: Record<ProposalStatus, string> = {
  draft: "Draft",
  sent: "Sent to client",
  accepted: "Accepted by client",
  declined: "Client asked for changes",
  withdrawn: "Replaced by a newer version",
};
