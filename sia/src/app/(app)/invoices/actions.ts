"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getPerson } from "@/lib/session";
import { parseNaira } from "@/lib/pipeline";

export type Result = { ok: boolean; message: string; url?: string };

// Calls the create-payment Edge Function with the person's own session, so
// the function sees who is paying. The Paystack secret stays in the function.
type FnReply = { url?: string; status?: string; error?: string };

async function callPaymentFunction(body: Record<string, unknown>): Promise<FnReply> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { error: "Please sign in again." };
  const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/create-payment`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  return (await r.json().catch(() => ({ error: "The payment service didn't answer." }))) as FnReply;
}

export async function payInvoice(id: string, channel: string): Promise<Result> {
  await getPerson();
  const r = await callPaymentFunction({ invoice_id: id, channel });
  if (!r.url) return { ok: false, message: r.error ?? "Couldn't start the payment." };
  return { ok: true, message: "Opening Paystack…", url: r.url };
}

// When Paystack sends the client back: confirm with Paystack straight away
// (the webhook does the same; whichever is first records it, once).
export async function confirmReturn(id: string, reference: string): Promise<Result> {
  await getPerson();
  const r = await callPaymentFunction({ reference });
  revalidatePath(`/invoices/${id}`);
  revalidatePath("/finance");
  if (r.status === "success") return { ok: true, message: "Payment confirmed. Thank you." };
  return { ok: false, message: r.error ?? "We haven't received confirmation from Paystack yet. This page will update." };
}

export async function recordManualPayment(id: string, reference: string, note: string): Promise<Result> {
  await getPerson();
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_manual_payment", { p_invoice: id, p_reference: reference, p_note: note });
  if (error) return { ok: false, message: error.message };
  revalidatePath(`/invoices/${id}`);
  revalidatePath("/finance");
  revalidatePath("/pipeline");
  return { ok: true, message: "Payment recorded." };
}

export async function createInvoice(form: FormData): Promise<Result> {
  await getPerson();
  const amount = parseNaira(String(form.get("amount") ?? ""));
  if (amount == null) return { ok: false, message: "Write the amount as a number, for example 2,400,000." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_invoice", {
    p_project: String(form.get("project_id") ?? ""),
    p_kind: String(form.get("kind") ?? "balance"),
    p_label: String(form.get("label") ?? ""),
    p_amount_kobo: amount,
    p_due_on: String(form.get("due_on") ?? "") || null,
  });
  if (error) return { ok: false, message: error.message };
  revalidatePath("/finance");
  return { ok: true, message: "Invoice sent to the client.", url: `/invoices/${data}` };
}
