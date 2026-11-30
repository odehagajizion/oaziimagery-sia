"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";

export async function retryEmail(id: string) {
  await requireRole("admin");
  const supabase = await createClient();
  const { error } = await supabase.rpc("retry_outbox", { p_id: id });
  revalidatePath("/automations");
  return { ok: !error };
}
