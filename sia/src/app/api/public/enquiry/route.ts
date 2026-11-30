import { NextResponse, type NextRequest } from "next/server";

// The website's contact form posts here, on our own domain, and this passes
// it to SIA's submit-enquiry function. Some networks can't reach Supabase's
// address directly, but can always reach app.oaziimagery.org. All checks
// (Turnstile, honeypot, hourly limits, allowed websites) stay in the function.

const ALLOWED = ["https://www.oaziimagery.org", "https://oaziimagery.org", "http://localhost:4321"];
const FUNCTION_URL = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/submit-enquiry`;

function cors(origin: string | null) {
  return {
    "Access-Control-Allow-Origin": origin && ALLOWED.includes(origin) ? origin : ALLOWED[0]!,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
    Vary: "Origin",
  };
}

export function OPTIONS(request: NextRequest) {
  return new NextResponse(null, { status: 204, headers: cors(request.headers.get("origin")) });
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const body = await request.text();
  if (body.length > 20_000) {
    return NextResponse.json({ ok: false, error: "That message is too long." }, { status: 413, headers: cors(origin) });
  }
  // The visitor's address, as Vercel saw it, so the hourly limits apply to
  // them rather than to this server.
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0]!.trim();
  try {
    const r = await fetch(FUNCTION_URL, {
      method: "POST",
      headers: {
        "Content-Type": request.headers.get("content-type") ?? "application/x-www-form-urlencoded",
        ...(origin ? { Origin: origin } : {}),
        ...(ip ? { "X-Forwarded-For": ip } : {}),
      },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const text = await r.text();
    return new NextResponse(text, { status: r.status, headers: { ...cors(origin), "Content-Type": "application/json" } });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Sorry, your message didn't send. Please try again, or email info@oaziimagery.org." },
      { status: 502, headers: cors(origin) },
    );
  }
}
