import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Clears the session cookie and goes to sign-in. Used when a session is
// still valid but its person no longer is (deactivated or removed), which a
// page can't fix because pages can't change cookies.
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const url = new URL("/sign-in", request.url);
  url.searchParams.set("ended", "1");
  return NextResponse.redirect(url);
}
