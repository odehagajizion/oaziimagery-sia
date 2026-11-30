"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getPerson } from "@/lib/session";
import { parseNaira } from "@/lib/pipeline";

export type Result = { ok: boolean; message: string };

const refresh = (projectId?: string, proposalId?: string) => {
  revalidatePath("/pipeline");
  revalidatePath("/");
  if (projectId) revalidatePath(`/projects/${projectId}`);
  if (proposalId) revalidatePath(`/proposals/${proposalId}`);
};

// Every action below runs as the signed-in person: the database functions
// and Row Level Security decide whether it is allowed.

export async function createProposal(projectId: string, templateId: string | null): Promise<Result> {
  await getPerson();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_proposal", { p_project: projectId, p_template: templateId || null });
  if (error) return { ok: false, message: error.message };
  refresh(projectId);
  redirect(`/proposals/${data}`);
}

export async function saveProposal(id: string, form: FormData): Promise<Result> {
  await getPerson();
  const fee = parseNaira(String(form.get("fee") ?? ""));
  if (String(form.get("fee") ?? "").trim() && fee == null) return { ok: false, message: "Write the fee as a number, for example 4,800,000." };
  const deliverables = String(form.get("deliverables") ?? "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-•*]\s*/, "").trim())
    .filter(Boolean);
  const shootDays = String(form.get("shoot_days") ?? "").trim();
  const deposit = Number(form.get("deposit_percent") ?? 50);
  if (!Number.isInteger(deposit) || deposit < 0 || deposit > 100) return { ok: false, message: "The deposit must be between 0 and 100%." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("proposals")
    .update({
      title: String(form.get("title") ?? "").trim() || "Proposal",
      summary: String(form.get("summary") ?? "").trim() || null,
      deliverables,
      shoot_days: shootDays ? Number(shootDays) : null,
      shoot_location: String(form.get("shoot_location") ?? "").trim() || null,
      fee_kobo: fee,
      deposit_percent: deposit,
      valid_until: String(form.get("valid_until") ?? "") || null,
    })
    .eq("id", id)
    .select("project_id")
    .maybeSingle();
  if (error) return { ok: false, message: error.message };
  if (!data) return { ok: false, message: "Only a draft can be edited, by an admin or the project lead." };
  refresh(data.project_id, id);
  return { ok: true, message: "Saved." };
}

export async function sendProposal(id: string, form: FormData): Promise<Result> {
  const saved = await saveProposal(id, form);
  if (!saved.ok) return saved;
  const supabase = await createClient();
  const { error } = await supabase.rpc("send_proposal", { p_proposal: id });
  if (error) return { ok: false, message: error.message };
  const { data } = await supabase.from("proposals").select("project_id").eq("id", id).single();
  refresh(data?.project_id, id);
  return { ok: true, message: "Sent. The client can now review it in their space, and an email is queued." };
}

export async function deleteDraft(id: string): Promise<Result> {
  await getPerson();
  const supabase = await createClient();
  const { data, error } = await supabase.from("proposals").delete().eq("id", id).eq("status", "draft").select("project_id").maybeSingle();
  if (error) return { ok: false, message: error.message };
  if (!data) return { ok: false, message: "Only a draft can be deleted." };
  refresh(data.project_id);
  redirect(`/projects/${data.project_id}`);
}

export async function respondToProposal(id: string, accept: boolean, note: string): Promise<Result> {
  await getPerson();
  const supabase = await createClient();
  const { error } = await supabase.rpc("respond_to_proposal", { p_proposal: id, p_accept: accept, p_note: note || null });
  if (error) return { ok: false, message: error.message };
  const { data } = await supabase.from("proposals").select("project_id").eq("id", id).single();
  refresh(data?.project_id, id);
  return {
    ok: true,
    message: accept
      ? "Thank you. We'll send your service agreement to sign next."
      : "Thank you. We've passed your notes to the team and will send an updated proposal.",
  };
}

export async function moveStage(projectId: string, to: number): Promise<Result> {
  await getPerson();
  const supabase = await createClient();
  const { error } = await supabase.rpc("advance_stage", { p_project: projectId, p_to: to });
  if (error) return { ok: false, message: error.message };
  refresh(projectId);
  return { ok: true, message: "Moved." };
}

export async function recordGate(projectId: string, gate: 1 | 2, note: string): Promise<Result> {
  await getPerson();
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_gate_offline", { p_project: projectId, p_gate: gate, p_note: note });
  if (error) return { ok: false, message: error.message };
  refresh(projectId);
  return { ok: true, message: gate === 1 ? "Agreement recorded as signed." : "Deposit recorded as paid." };
}
