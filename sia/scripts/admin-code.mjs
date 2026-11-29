// Admin fallback for when sign-in emails are not arriving.
// Prints a one-time 6-digit sign-in code for an EXISTING SIA account,
// without sending an email. Needs the secret key in .env.local, so only
// whoever holds the server settings can use it. Never creates accounts.
//
//   npm run admin:code -- someone@example.org
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const email = (process.argv[2] ?? "").trim().toLowerCase();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error("Usage: npm run admin:code -- someone@example.org");
  process.exit(1);
}

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
if (!env.SUPABASE_SECRET_KEY) {
  console.error("Add SUPABASE_SECRET_KEY to .env.local first.");
  process.exit(1);
}

const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

// Only for people already in SIA and active.
const { data: person } = await db.from("people").select("full_name, role, active, user_id").eq("email", email).maybeSingle();
if (!person || !person.active || !person.user_id) {
  console.error(`No active SIA account for ${email}.`);
  process.exit(1);
}

const { data, error } = await db.auth.admin.generateLink({ type: "magiclink", email });
if (error || !data?.properties?.email_otp) {
  console.error("Could not create a code:", error?.message ?? "no code returned");
  process.exit(1);
}
console.log(`\nSign-in code for ${person.full_name} (${person.role}): ${data.properties.email_otp}`);
console.log("Enter it on the code screen after requesting a code for this email. It expires in 10 minutes.\n");
