import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

// Download the signed PDF. Access is checked with the person's own session
// (Row Level Security); only then does the server hand out a link that
// expires in 60 seconds.
export async function GET(_req: NextRequest, ctx: RouteContext<"/agreements/[id]/pdf">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data } = await supabase.from("contracts").select("pdf_path, reference").eq("id", id).maybeSingle();
  if (!data?.pdf_path) return new NextResponse("Not found", { status: 404 });
  const admin = createAdminClient();
  const { data: link, error } = await admin.storage.from("contracts").createSignedUrl(data.pdf_path, 60, { download: `${data.reference}.pdf` });
  if (error || !link) return new NextResponse("Could not create the download link", { status: 500 });
  return NextResponse.redirect(link.signedUrl);
}
