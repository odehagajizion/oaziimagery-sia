// Local only: creates sign-in accounts for the sample team in supabase/seed.sql.
// Each account links itself to its people row by email (database trigger).
// Run after `npm run db:reset`. Refuses to run against anything but localhost.
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.development.local", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const url = env.NEXT_PUBLIC_SUPABASE_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url ?? "")) {
  console.error("Refusing to seed: NEXT_PUBLIC_SUPABASE_URL is not a local address.");
  process.exit(1);
}
const db = createClient(url, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

const { data: people, error } = await db.from("people").select("email, full_name, role").in("role", ["admin", "team_lead", "member", "editor"]);
if (error) throw error;
for (const p of people) {
  const { error: e } = await db.auth.admin.createUser({ email: p.email, email_confirm: true });
  console.log(e ? `  ${p.email}: ${e.message}` : `  created ${p.email} (${p.role})`);
}
