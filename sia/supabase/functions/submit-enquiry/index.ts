// submit-enquiry: the website contact form posts here.
// Verifies Turnstile, drops bots caught by the honeypot, rate-limits by email
// and IP, then inserts the enquiry. A database trigger queues the booking
// confirmation and the admin alert. No account is created.
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED = (Deno.env.get("ALLOWED_ORIGINS") ?? "https://www.oaziimagery.org,https://oaziimagery.org,http://localhost:4321")
  .split(",")
  .map((s) => s.trim());

function cors(origin: string | null) {
  const allow = origin && ALLOWED.includes(origin) ? origin : ALLOWED[0]!;
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
    Vary: "Origin",
  };
}

const reply = (status: number, body: Record<string, unknown>, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "Content-Type": "application/json" } });

function serviceKey() {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    return Object.values(keys)[0] as string;
  } catch {
    return "";
  }
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function turnstileOk(token: string, ip: string | null) {
  const secret = Deno.env.get("TURNSTILE_SECRET_KEY");
  // ALLOW_NO_TURNSTILE=true accepts forms that carry no token (for local
  // development, or to pause Turnstile on the website). A token that is
  // sent is always checked.
  const allowNone = Deno.env.get("ALLOW_NO_TURNSTILE") === "true";
  if (!token) {
    console.log(`turnstile: no token (${allowNone ? "accepted" : "refused"})`);
    return allowNone;
  }
  if (!secret) return allowNone;
  const form = new FormData();
  form.append("secret", secret);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
  const data = await r.json().catch(() => ({}));
  console.log(`turnstile: ${data.success === true ? "verified" : `failed ${JSON.stringify(data["error-codes"] ?? [])}`}`);
  return data.success === true;
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== "POST") return reply(405, { ok: false, error: "Method not allowed" }, origin);
  if (origin && !ALLOWED.includes(origin)) return reply(403, { ok: false, error: "Origin not allowed" }, origin);

  let f: Record<string, unknown> = {};
  const type = req.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/json")) f = await req.json();
    else f = Object.fromEntries(new URLSearchParams(await req.text()));
  } catch {
    return reply(400, { ok: false, error: "Could not read the form" }, origin);
  }

  // Honeypot: people never fill this hidden field. Pretend it worked.
  if (text(f.company_website, 200)) return reply(200, { ok: true }, origin);

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || null;
  if (!(await turnstileOk(text(f["cf-turnstile-response"], 2048), ip))) {
    return reply(400, {
      ok: false,
      error: "We couldn't confirm you're not a robot. Please wait a few seconds and press Send again, or email info@oaziimagery.org.",
    }, origin);
  }

  const name = text(f.name, 120);
  const email = text(f.email, 200).toLowerCase();
  const message = text(f.message ?? f.enquiry, 5000);
  if (!name || !EMAIL.test(email) || !message) {
    return reply(400, { ok: false, error: "Please add your name, a valid email and a short message." }, origin);
  }

  const db = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey(), { auth: { persistSession: false } });

  // Rate limits: 3 per email and 5 per IP address in an hour.
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const [{ count: byEmail }, { count: byIp }] = await Promise.all([
    db.from("enquiries").select("id", { count: "exact", head: true }).eq("email", email).gte("created_at", hourAgo),
    ip
      ? db.from("enquiries").select("id", { count: "exact", head: true }).eq("submitter_ip", ip).gte("created_at", hourAgo)
      : Promise.resolve({ count: 0 }),
  ]);
  if ((byEmail ?? 0) >= 3 || (byIp ?? 0) >= 5) {
    return reply(429, { ok: false, error: "We've already received your message. We'll reply within 48 hours." }, origin);
  }

  const callDate = text(f.call_date, 16);
  const services = text(f.services, 500)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const { error } = await db.from("enquiries").insert({
    contact_name: name,
    organisation_name: text(f.organisation, 200) || null,
    email,
    phone: text(f.phone, 40) || null,
    sector: text(f.sector, 120) || null,
    services,
    message,
    requested_call_at: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(callDate) ? callDate : null,
    requested_call_label: text(f.call_slot, 80) || null,
    whatsapp_opt_in: ["on", "true", "yes", "1"].includes(text(f.whatsapp_opt_in, 10).toLowerCase()),
    source: "website",
    submitter_ip: ip,
  });
  if (error) {
    console.error("insert failed", error.message);
    return reply(500, { ok: false, error: "Sorry, your message didn't send. Please email info@oaziimagery.org." }, origin);
  }
  return reply(200, { ok: true }, origin);
});
