// paystack-webhook: Paystack calls this when a payment succeeds.
// 1. Rejects anything without a valid x-paystack-signature (HMAC-SHA512 of
//    the raw body with the secret key).
// 2. Re-checks the transaction with Paystack's API.
// 3. Records it once; a repeated webhook changes nothing.
import { recordVerified, secret, serviceClient } from "../_shared/paystack.ts";

async function validSignature(raw: string, signature: string | null) {
  if (!signature) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret()), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw));
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  // Constant-time comparison.
  if (hex.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  // Not set up yet: answer 503 so Paystack retries later instead of losing the event.
  if (!Deno.env.get("PAYSTACK_SECRET_KEY")) {
    console.error("PAYSTACK_SECRET_KEY is not set; webhook cannot verify signatures");
    return new Response("Not configured", { status: 503 });
  }
  const raw = await req.text();
  if (!(await validSignature(raw, req.headers.get("x-paystack-signature")))) {
    console.warn("rejected webhook with a bad signature");
    return new Response("Invalid signature", { status: 401 });
  }
  const event = JSON.parse(raw);
  if (event?.event !== "charge.success" || typeof event?.data?.reference !== "string") {
    return new Response("ignored", { status: 200 });
  }
  try {
    const r = await recordVerified(serviceClient(), event.data.reference);
    return new Response(JSON.stringify(r), { status: 200, headers: { "Content-Type": "application/json" } });
  } catch (e) {
    console.error("webhook failed", e);
    return new Response("error", { status: 500 }); // Paystack retries
  }
});
