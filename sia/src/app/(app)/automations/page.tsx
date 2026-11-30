import type { Metadata } from "next";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { daysAgo, slotLabel } from "@/lib/format";
import { Card, Empty, PageHeader, Stat } from "@/components/ui";
import { Retry } from "./Retry";

export const metadata: Metadata = { title: "Automations" };

// What the system sent, what is waiting and what failed. Admin only.
const STATUS: Record<string, string> = {
  queued: "bg-amber-tint text-amber",
  sent: "bg-green-tint text-green",
  failed: "bg-red-tint text-red",
  skipped: "bg-line text-muted",
};
const LABEL: Record<string, string> = { queued: "Waiting", sent: "Sent", failed: "Failed", skipped: "Skipped" };

export default async function AutomationsPage({ searchParams }: PageProps<"/automations">) {
  await requireRole("admin");
  const { show } = await searchParams;
  const filter = typeof show === "string" && show in LABEL ? show : null;
  const supabase = await createClient();
  const since = daysAgo(7);

  let q = supabase
    .from("outbox")
    .select("id, template, to_email, status, attempts, last_error, sent_at, created_at, people:to_person(full_name, email)")
    .eq("channel", "email")
    .order("created_at", { ascending: false })
    .limit(100);
  if (filter) q = q.eq("status", filter);

  const count = (status: string) =>
    supabase.from("outbox").select("id", { count: "exact", head: true }).eq("channel", "email").eq("status", status).gte("created_at", since);
  const [{ data: rows }, sent, queued, failed, later] = await Promise.all([
    q,
    count("sent"),
    count("queued"),
    supabase.from("outbox").select("id", { count: "exact", head: true }).eq("channel", "email").eq("status", "failed"),
    supabase.from("outbox").select("id", { count: "exact", head: true }).eq("channel", "whatsapp").eq("status", "queued"),
  ]);

  type Row = {
    id: string; template: string; to_email: string | null; status: string; attempts: number; last_error: string | null;
    sent_at: string | null; created_at: string; people: { full_name: string; email: string } | null;
  };

  return (
    <>
      <PageHeader title="Automations" subtitle="Emails SIA sends for you, checked every minute" actions={<span />} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Sent" value={String(sent.count ?? 0)} note="last 7 days" />
        <Stat label="Waiting" value={String(queued.count ?? 0)} note="go out within a minute or two" />
        <Stat label="Failed" value={String(failed.count ?? 0)} note="gave up after 5 tries" />
        <Stat label="WhatsApp" value={String(later.count ?? 0)} note="queued for when WhatsApp is connected" />
      </div>

      <Card>
        <nav aria-label="Filter" className="mb-4 flex flex-wrap gap-2 text-sm">
          {[["", "All"], ...Object.entries(LABEL)].map(([k, l]) => (
            <a key={k} href={k ? `/automations?show=${k}` : "/automations"} aria-current={(filter ?? "") === k ? "page" : undefined}
               className={`rounded-full px-3 py-1.5 font-semibold ${(filter ?? "") === k ? "bg-blue text-white" : "bg-paper text-body"}`}>
              {l}
            </a>
          ))}
        </nav>
        {(rows ?? []).length ? (
          <ul className="flex flex-col divide-y divide-line">
            {((rows ?? []) as unknown as Row[]).map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="font-semibold">{r.template.replaceAll("_", " ")}</div>
                  <div className="truncate text-sm text-muted">
                    To {r.people?.full_name ?? r.to_email ?? "nobody"} · {slotLabel(r.sent_at ?? r.created_at)}
                    {r.attempts > 1 ? ` · ${r.attempts} tries` : ""}
                  </div>
                  {r.last_error && r.status !== "sent" && <div className="mt-0.5 text-sm text-red">{r.last_error.replace(/^permanent:\s*/, "")}</div>}
                </div>
                <div className="flex items-center gap-3">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS[r.status] ?? ""}`}>{LABEL[r.status] ?? r.status}</span>
                  {(r.status === "failed" || r.status === "skipped") && <Retry id={r.id} />}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Nothing here yet.</Empty>
        )}
      </Card>
    </>
  );
}
