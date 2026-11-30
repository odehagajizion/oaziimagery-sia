// create-payment: called by the signed-in client.
//   { invoice_id, channel }  → starts a Paystack checkout, returns its link
//   { reference }            → re-checks a payment when the client returns
// The person's own session decides which invoices they can see (RLS), and
// the Paystack secret never leaves this function.
import { createClient } from "npm:@supabase/supabase-js@2";
import { PAYSTACK, recordVerified, secret, serviceClient } from "../_shared/paystack.ts";

const APP_URL = (Deno.env.get("APP_URL") ?? "https://app.oaziimagery.org").replace(/\/$/, "");
const CHANNELS: Record<string, string[]> = { card: ["card"], bank_transfer: ["bank_transfer"], ussd: ["ussd"] };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });
  const auth = req.headers.get("Authorization") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
  const asUser = createClient(Deno.env.get("SUPABASE_URL")!, anonKey, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false },
  });
  const { data: who } = await asUser.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
  if (!who.user) return json(401, { error: "Please sign in again." });

  const body = await req.json().catch(() => ({}));

  // Returning from Paystack: confirm with Paystack and record it.
  if (typeof body.reference === "string") {
    const { data: inv } = await asUser.from("invoices").select("id").eq("paystack_ref", body.reference).maybeSingle();
    if (!inv) return json(404, { error: "Payment not found." });
    try {
      const r = await recordVerified(serviceClient(), body.reference);
      return json(200, { status: r.status });
    } catch (e) {
      console.error(e);
      return json(500, { error: "We couldn't confirm the payment yet. It will update automatically." });
    }
  }

  // Starting a payment. RLS: only the client of the project (or an admin) sees the invoice.
  const { data: invoice } = await asUser
    .from("invoices")
    .select("id, reference, amount_kobo, status, project_id")
    .eq("id", body.invoice_id ?? "")
    .maybeSingle();
  if (!invoice) return json(404, { error: "Invoice not found." });
  if (invoice.status !== "sent") return json(400, { error: invoice.status === "paid" ? "This invoice is already paid." : "This invoice can't be paid." });

  const reference = `${invoice.reference}-${crypto.randomUUID().slice(0, 8)}`;
  const r = await fetch(`${PAYSTACK}/transaction/initialize`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      email: who.user.email,
      amount: invoice.amount_kobo,
      currency: "NGN",
      reference,
      callback_url: `${APP_URL}/invoices/${invoice.id}`,
      channels: CHANNELS[body.channel] ?? ["card", "bank_transfer", "ussd"],
      metadata: { invoice_id: invoice.id, invoice_reference: invoice.reference },
    }),
  });
  const started = await r.json().catch(() => ({}));
  if (!r.ok || !started?.data?.authorization_url) {
    console.error("paystack initialize failed", started?.message);
    return json(502, { error: "Paystack couldn't start the payment. Please try again." });
  }
  const { error } = await serviceClient().rpc("set_invoice_paystack_ref", { p_invoice: invoice.id, p_reference: reference });
  if (error) return json(500, { error: "Couldn't save the payment reference." });
  return json(200, { url: started.data.authorization_url });
});
