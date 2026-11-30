"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { parseNaira } from "@/lib/pipeline";

export type Result = { ok: boolean; message: string; id?: string };

// Admin only (also enforced by Row Level Security).
export async function saveTemplate(id: string | null, form: FormData): Promise<Result> {
  await requireRole("admin");
  const name = String(form.get("name") ?? "").trim();
  if (!name) return { ok: false, message: "Give the template a name." };
  const feeText = String(form.get("fee") ?? "").trim();
  const fee = parseNaira(feeText);
  if (feeText && fee == null) return { ok: false, message: "Write the fee as a number, or leave it empty." };
  const deposit = Number(form.get("deposit_percent") ?? 50);
  if (!Number.isInteger(deposit) || deposit < 0 || deposit > 100) return { ok: false, message: "The deposit must be between 0 and 100%." };
  const days = String(form.get("shoot_days") ?? "").trim();

  const row = {
    name,
    service: String(form.get("service") ?? "").trim() || null,
    summary: String(form.get("summary") ?? "").trim() || null,
    deliverables: String(form.get("deliverables") ?? "")
      .split(/\r?\n/)
      .map((l) => l.replace(/^[-•*]\s*/, "").trim())
      .filter(Boolean),
    shoot_days: days ? Number(days) : null,
    fee_kobo: fee,
    deposit_percent: deposit,
    active: form.get("active") === "on",
  };
  const supabase = await createClient();
  const q = id ? supabase.from("templates").update(row).eq("id", id) : supabase.from("templates").insert(row);
  const { data, error } = await q.select("id").single();
  if (error) return { ok: false, message: error.message };
  revalidatePath("/templates");
  return { ok: true, message: "Saved.", id: data.id };
}
