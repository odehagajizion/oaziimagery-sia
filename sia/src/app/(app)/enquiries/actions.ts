"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/session";

export type ActionResult = { ok: boolean; message: string };

// Confirm the discovery call. The database function does the checks and the
// records (organisation, client contact, project at Discovery call, owner and
// lead, queued messages); then the client's account is created so they can
// sign in with an email code. Public sign-up stays off.
export async function confirmCall(input: {
  enquiryId: string;
  callAt: string;
  ownerId: string | null;
  leadId: string | null;
}): Promise<ActionResult> {
  await requireRole("admin");
  if (!input.callAt) return { ok: false, message: "Pick a time for the call." };
  const when = new Date(input.callAt);
  if (Number.isNaN(when.getTime())) return { ok: false, message: "That call time isn't valid." };
  if (when.getTime() < Date.now() - 5 * 60_000) return { ok: false, message: "Pick a call time in the future." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_enquiry_call", {
    p_enquiry: input.enquiryId,
    p_call_at: when.toISOString(),
    p_owner: input.ownerId || null,
    p_lead: input.leadId || null,
  });
  if (error) return { ok: false, message: error.message };

  // Create the client's login (the account links itself to the new people row
  // by email). If it already exists, there is nothing to do.
  const { data: enquiry } = await supabase.from("enquiries").select("email").eq("id", input.enquiryId).single();
  if (enquiry?.email) {
    const admin = createAdminClient();
    const { error: inviteError } = await admin.auth.admin.createUser({ email: enquiry.email.toLowerCase(), email_confirm: true });
    if (inviteError && !/already been registered|already exists/i.test(inviteError.message)) {
      revalidatePath("/enquiries");
      revalidatePath("/");
      return { ok: false, message: `Call confirmed, but the client's account wasn't created: ${inviteError.message}` };
    }
  }

  revalidatePath("/enquiries");
  revalidatePath("/");
  return { ok: true, message: "Call confirmed. The client's invitation and calendar invite are queued." };
}

export async function declineEnquiry(enquiryId: string, reason: string): Promise<ActionResult> {
  await requireRole("admin");
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_enquiry", { p_enquiry: enquiryId, p_reason: reason.trim() || "Declined" });
  if (error) return { ok: false, message: error.message };
  revalidatePath("/enquiries");
  revalidatePath("/");
  return { ok: true, message: "Enquiry closed." };
}
