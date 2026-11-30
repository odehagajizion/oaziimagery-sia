// send-outbox: sends the queued emails. pg_cron calls it every minute (only
// when something is due) with the shared secret kept in Vault.
//   1. Checks the secret with the database.
//   2. Claims a small batch (each email is locked for 5 minutes, so two runs
//      never send the same one).
//   3. Renders and sends each one, then records success or the error.
//      Failed emails retry after 1, 4, 9 and 16 minutes, then stop.
//
// Sends through Resend when RESEND_API_KEY is set, otherwise SMTP
// (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS) over one connection per run.
// Supabase blocks ports 25 and 587, so hosted SMTP must use port 465.
import { serviceClient } from "../_shared/paystack.ts";
import { Smtp, type Message } from "./smtp.ts";
import { render, toHtml, toText, type Outbox } from "./templates.ts";

const APP_URL = (Deno.env.get("APP_URL") ?? "https://app.oaziimagery.org").replace(/\/$/, "");
const FROM = Deno.env.get("EMAIL_FROM") ?? "OAZI IMAGERY <hello@oaziimagery.org>";
const REPLY_TO = Deno.env.get("EMAIL_REPLY_TO") || undefined;
// Small batches keep each run well inside the Edge Function CPU limit; the
// next run (a minute later) picks up the rest.
const BATCH = 8;

type Transport = { send: (m: Message) => Promise<string | null>; close: () => Promise<void> };

function transport(): Transport | null {
  const resend = Deno.env.get("RESEND_API_KEY");
  if (resend) {
    return {
      send: async (m) => {
        const r = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${resend}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from: m.from, to: [m.to], subject: m.subject, html: m.html, text: m.text, reply_to: m.replyTo }),
        });
        const body = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(`${r.status >= 400 && r.status < 500 && r.status !== 429 ? "permanent: " : ""}Resend ${r.status}: ${body?.message ?? "error"}`);
        return body?.id ?? null;
      },
      close: async () => {},
    };
  }
  const host = Deno.env.get("SMTP_HOST");
  if (!host) return null;
  // Opened on the first message, reused for the rest of the run.
  let smtp: Smtp | null = null;
  return {
    send: async (m) => {
      if (!smtp) {
        const s = new Smtp({
          host,
          port: Number(Deno.env.get("SMTP_PORT") ?? "465"),
          user: Deno.env.get("SMTP_USER") || undefined,
          pass: Deno.env.get("SMTP_PASS") ?? "",
          heloName: m.from.match(/@([^>\s]+)/)?.[1] ?? "localhost",
        });
        await s.open();
        smtp = s;
      }
      try {
        return await smtp.send(m);
      } catch (e) {
        // A broken connection is reopened for the next message.
        if (!(e instanceof Error) || !e.message.startsWith("permanent:")) {
          await smtp.close();
          smtp = null;
        }
        throw e;
      }
    },
    close: async () => {
      await smtp?.close();
    },
  };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });
  const db = serviceClient();
  const { data: ok } = await db.rpc("outbox_secret_ok", { p_secret: req.headers.get("x-outbox-secret") ?? "" });
  if (ok !== true) return json(401, { error: "Not allowed" });

  const t = transport();
  // Not set up: leave everything queued rather than using up the retries.
  if (!t) {
    console.error("No email transport: set RESEND_API_KEY or SMTP_HOST/SMTP_USER/SMTP_PASS");
    return json(503, { error: "Email not configured" });
  }

  const { data: batch, error } = await db.rpc("claim_outbox", { p_limit: BATCH });
  if (error) return json(500, { error: error.message });

  let sent = 0, failed = 0;
  try {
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
        const id = await t.send({ from: FROM, replyTo: REPLY_TO, to, subject: e.subject, html: toHtml(e, APP_URL), text: toText(e, APP_URL) });
        await db.rpc("finish_outbox", { p_id: m.id, p_ok: true, p_error: null, p_provider_id: id });
        sent++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error("send failed", m.id, m.template, msg);
        await db.rpc("finish_outbox", { p_id: m.id, p_ok: false, p_error: msg, p_provider_id: null });
        failed++;
      }
    }
  } finally {
    await t.close();
  }
  return json(200, { sent, failed });
});
