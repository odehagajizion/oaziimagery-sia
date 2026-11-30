import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { BoardProject } from "@/lib/pipeline";

// Projects as the pipeline shows them. Row Level Security decides which
// projects come back, and fees only reach those allowed to see them.
export async function loadBoard(): Promise<BoardProject[]> {
  const supabase = await createClient();
  const [{ data: projects }, { data: fees }, { data: proposals }, { data: members }] = await Promise.all([
    supabase.from("projects").select("id, title, stage, agreement_signed_at, deposit_paid_at, organisations(name)").order("updated_at", { ascending: false }),
    supabase.from("project_finance").select("project_id, fee_kobo"),
    supabase.from("proposals").select("id, project_id, status, view_count, version").neq("status", "withdrawn").order("version", { ascending: false }),
    supabase.from("project_members").select("project_id, role, people(full_name)").eq("role", "lead"),
  ]);
  const feeOf = new Map((fees ?? []).map((f) => [f.project_id as string, f.fee_kobo as number | null]));
  const proposalOf = new Map<string, BoardProject["proposal"]>();
  for (const p of proposals ?? []) if (!proposalOf.has(p.project_id)) proposalOf.set(p.project_id, { id: p.id, status: p.status, view_count: p.view_count });
  const leadOf = new Map((members ?? []).map((m) => [m.project_id as string, (m.people as unknown as { full_name: string } | null)?.full_name ?? null]));

  return (projects ?? []).map((p) => ({
    id: p.id,
    title: p.title,
    stage: p.stage,
    org: (p.organisations as unknown as { name: string } | null)?.name ?? "",
    leadName: leadOf.get(p.id) ?? null,
    fee: feeOf.has(p.id) ? (feeOf.get(p.id) ?? null) : null,
    agreementSigned: Boolean(p.agreement_signed_at),
    depositPaid: Boolean(p.deposit_paid_at),
    proposal: proposalOf.get(p.id) ?? null,
  }));
}

