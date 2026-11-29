"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type CodeState = { ok: boolean; error?: string };

// Sends a 6-digit code. Unknown or inactive emails get exactly the same reply
// as invited ones, so nobody can test which addresses have accounts.
export async function sendCode(email: string): Promise<CodeState> {
  const clean = email.trim().toLowerCase();
  if (!EMAIL.test(clean)) return { ok: false, error: "Enter a valid email address." };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({ email: clean, options: { shouldCreateUser: false } });
  if (error && error.status === 429) {
    return { ok: false, error: "Too many attempts. Wait a minute, then try again." };
  }
  // A server-side failure (for example, the email service is down or
  // misconfigured) is not about the address, so it is safe to say so.
  if (error && (error.status ?? 500) >= 500) {
    console.error("sign-in code could not be sent:", error.message);
    return { ok: false, error: "We couldn't send your code just now. Please try again in a few minutes." };
  }
  // Unknown or not-invited emails: same reply as invited ones.
  if (error) console.warn("sign-in code not sent:", error.message);
  return { ok: true };
}

export async function verifyCode(email: string, token: string): Promise<CodeState> {
  const code = token.replace(/\D/g, "");
  if (code.length !== 6) return { ok: false, error: "Enter all 6 digits." };
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code, type: "email" });
  if (error) {
    return {
      ok: false,
      error: error.status === 429
        ? "Too many attempts. Wait a minute, then try again."
        : "That code didn't work. Check it, or ask for a new one.",
    };
  }
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/sign-in");
}
