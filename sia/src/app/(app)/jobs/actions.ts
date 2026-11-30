"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getPerson } from "@/lib/session";

// Editing and review. The database functions decide who may do what.
export type Result = { ok: boolean; message: string; id?: string };

const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

function refresh(projectId?: string, jobId?: string) {
  revalidatePath("/jobs");
  if (jobId) revalidatePath(`/jobs/${jobId}`);
  if (projectId) revalidatePath(`/projects/${projectId}`);
}

export async function briefEditor(projectId: string, deliverableId: string, fd: FormData): Promise<Result> {
  await getPerson();
  const db = await createClient();
  const { data, error } = await db.rpc("brief_editor", {
    p_deliverable: deliverableId,
    p_editor: text(fd, "editor_id"),
    p_brief: text(fd, "brief"),
    p_footage_url: text(fd, "footage_url") || null,
    p_due_on: text(fd, "due_on") || null,
  });
  if (error) return { ok: false, message: error.message };
  refresh(projectId, data as string);
  return { ok: true, message: "Editor briefed. They've been emailed.", id: data as string };
}

export async function submitVersion(projectId: string, jobId: string, fd: FormData): Promise<Result> {
  await getPerson();
  const db = await createClient();
  const { error } = await db.rpc("submit_version", { p_job: jobId, p_review_url: text(fd, "review_url"), p_note: text(fd, "note") || null });
  if (error) return { ok: false, message: error.message };
  refresh(projectId, jobId);
  return { ok: true, message: "Sent for review. The lead has been emailed." };
}

export async function reviewVersion(projectId: string, jobId: string, versionId: string, send: boolean, note: string): Promise<Result> {
  await getPerson();
  const db = await createClient();
  const { error } = await db.rpc("review_version", { p_version: versionId, p_send: send, p_note: note || null });
  if (error) return { ok: false, message: error.message };
  refresh(projectId, jobId);
  revalidatePath("/pipeline");
  return { ok: true, message: send ? "Sent to the client." : "Notes sent to the editor." };
}

export async function clientRespond(projectId: string, versionId: string, approve: boolean, note: string): Promise<Result> {
  await getPerson();
  const db = await createClient();
  const { error } = await db.rpc("client_respond_version", { p_version: versionId, p_approve: approve, p_note: note || null });
  if (error) return { ok: false, message: error.message };
  refresh(projectId);
  return { ok: true, message: approve ? "Approved. Thank you!" : "Thanks, we've passed your notes to the team." };
}
