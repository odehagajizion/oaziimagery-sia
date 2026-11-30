// Shared Paystack helpers for create-payment and paystack-webhook.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

export const PAYSTACK = "https://api.paystack.co";

export function secret() {
  const s = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!s) throw new Error("PAYSTACK_SECRET_KEY is not set");
  return s;
}

export function serviceKey() {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try {
    return Object.values(JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"))[0] as string;
  } catch {
    return "";
  }
}

export function serviceClient(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, serviceKey(), { auth: { persistSession: false } });
}

// Asks Paystack itself whether a transaction succeeded. Never trust the
// browser or the webhook body alone.
export async function verifyTransaction(reference: string) {
  const r = await fetch(`${PAYSTACK}/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${secret()}` },
  });
  const body = await r.json().catch(() => ({}));
  return body?.data as
    | { status: string; reference: string; amount: number; currency: string; channel: string; paid_at: string; metadata?: { invoice_id?: string } }
    | undefined;
}

// Records a verified, successful Paystack transaction against its invoice.
// Safe to call twice: record_payment ignores a reference it has seen.
export async function recordVerified(db: SupabaseClient, reference: string) {
  const tx = await verifyTransaction(reference);
  if (!tx || tx.status !== "success") return { recorded: false, status: tx?.status ?? "unknown" };
  if (tx.currency !== "NGN") return { recorded: false, status: "wrong_currency" };

  let invoiceId = tx.metadata?.invoice_id;
  if (!invoiceId) {
    const { data } = await db.from("invoices").select("id").eq("paystack_ref", reference).maybeSingle();
    invoiceId = data?.id;
  }
  if (!invoiceId) return { recorded: false, status: "unknown_invoice" };

  const { data, error } = await db.rpc("record_payment", {
    p_invoice: invoiceId,
    p_provider: "paystack",
    p_reference: reference,
    p_amount_kobo: tx.amount,
    p_channel: tx.channel,
    p_paid_at: tx.paid_at ?? new Date().toISOString(),
    p_note: null,
    p_raw: tx,
    p_recorded_by: null,
  });
  if (error) throw new Error(error.message);
  return { recorded: data === true, status: "success", invoiceId };
}
