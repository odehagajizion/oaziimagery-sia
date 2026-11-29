import "server-only";
import { createClient } from "@supabase/supabase-js";

// Bypasses Row Level Security. Server only, and only for the few steps the
// design gives to server functions (creating accounts). Never import this
// from a client component.
export function createAdminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
