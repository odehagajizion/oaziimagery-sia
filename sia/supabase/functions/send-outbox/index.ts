// send-outbox: sends the queued emails. pg_cron calls it every minute (only
// when something is due) with the shared secret kept in Vault.
//   1. Checks the secret with the database.
//   2. Claims a batch (each email is locked for 5 minutes, so two runs never
//      send the same one).
//   3. Renders and sends each one, then records success or the error.
//      Failed emails retry after 1, 4, 9 and 16 minutes, then stop.
//
// Sends through Resend when RESEND_API_KEY is set, otherwise SMTP
// (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS). Supabase blocks ports 25 and
// 587, so hosted SMTP must use port 465.
import nodemailer from "npm:nodemailer@6.9.16";
import { serviceClient } from "../_shared/paystack.ts";
import { render, toHtml, toText, type Outbox } from "./templates.ts";

const APP_URL = (Deno.env.get("APP_URL") ?? "https://app.oaziimagery.org").replace(/\/$/, "");
const FROM = Deno.env.get("EMAIL_FROM") ?? "OAZI IMAGERY <hello@oaziimagery.org>";
const REPLY_TO = Deno.env.get("EMAIL_REPLY_TO") ?? undefined;

type Mail = { to: string; subject: string; html: string; text: string };

function transport(): ((m: Mail) => Promise<string | null>) | null {
  const resend = Deno.env.get("RESEND_API_KEY");
  if (resend) {
    return async (m) => {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resend}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: FROM, to: [m.to], subject: m.subject, html: m.html, text: m.text, reply_to: REPLY_TO }),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`${r.status >= 400 && r.status < 500 && r.status !== 429 ? "permanent: " : ""}Resend ${r.status}: ${body?.message ?? "error"}`);
      return body?.id ?? null;
    };
  }
  const host = Deno.env.get("SMTP_HOST");
  if (!host) return null;
  const port = Number(Deno.env.get("SMTP_PORT") ?? "465");
  const user = Deno.env.get("SMTP_USER");
  const smtp = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: user ? { user, pass: Deno.env.get("SMTP_PASS") ?? "" } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
  });
  return async (m) => {
    const info = await smtp.sendMail({ from: FROM, replyTo: REPLY_TO, to: m.to, subject: m.subject, html: m.html, text: m.text });
    return info.messageId ?? null;
  };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });
  const db = serviceClient();
  const { data: ok } = await db.rpc("outbox_secret_ok", { p_secret: req.headers.get("x-outbox-secret") ?? "" });
  if (ok !== true) return json(401, { error: "Not allowed" });

  const send = transport();
  // Not set up: leave everything queued rather than using up the retries.
  if (!send) {
    console.error("No email transport: set RESEND_API_KEY or SMTP_HOST/SMTP_USER/SMTP_PASS");
    return json(503, { error: "Email not configured" });
  }

  const { data: batch, error } = await db.rpc("claim_outbox", { p_limit: 20 });
  if (error) return json(500, { error: error.message });

  let sent = 0, failed = 0;
  for (const m of (batch ?? []) as Outbox[]) {
    try {
      // A person's current address wins over the one stored when queued; a
      // deactivated person gets nothing.
      let to = m.to_email;
      if (m.to_person) {
        const { data } = await db.from("people").select("email, active").eq("id", m.to_person).maybeSingle();
        if (data && !data.active) throw new Error("permanent: person is deactivated");
        to = data?.email ?? to;
      }
      if (!to) throw new Error("permanent: no email address");
      const e = await render(db, m);
      if (!e) throw new Error(`permanent: no email for template ${m.template}, or its record is gone`);
      const id = await send({ to, subject: e.subject, html: toHtml(e, APP_URL), text: toText(e, APP_URL) });
      await db.rpc("finish_outbox", { p_id: m.id, p_ok: true, p_error: null, p_provider_id: id });
      sent++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("send failed", m.id, m.template, msg);
      await db.rpc("finish_outbox", { p_id: m.id, p_ok: false, p_error: msg, p_provider_id: null });
      failed++;
    }
  }
  return json(200, { sent, failed });
});
