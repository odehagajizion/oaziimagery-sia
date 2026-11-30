import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { STAGES } from "@/lib/format";
import { Card, Empty, PageHeader, Stat } from "@/components/ui";

export const metadata: Metadata = { title: "Reports" };

type Row = {
  id: string; title: string; stage: number;
  organisations: { name: string } | null;
  project_feedback: { rating: number; testimonial_ok: boolean; comment: string | null } | null;
  impact_checkins: { day: number; status: string; people_reached: number | null; views: number | null }[];
};

// Delivered work across all clients: ratings, quotes we may use, and what
// the check-ins say. Admin only.
export default async function ReportsPage() {
  await requireRole("admin");
  const supabase = await createClient();
  const { data } = await supabase
    .from("projects")
    .select("id, title, stage, organisations(name), project_feedback(rating, testimonial_ok, comment), impact_checkins(day, status, people_reached, views)")
    .gte("stage", 6)
    .order("updated_at", { ascending: false })
    .limit(200);
  const rows = (data ?? []) as unknown as Row[];

  const rated = rows.filter((r) => r.project_feedback);
  const avg = rated.length ? rated.reduce((s, r) => s + r.project_feedback!.rating, 0) / rated.length : null;
  const reachOf = (r: Row) => Math.max(0, ...r.impact_checkins.filter((c) => c.status === "answered").map((c) => c.people_reached ?? 0));
  const totalReach = rows.reduce((s, r) => s + reachOf(r), 0);
  const quotes = rated.filter((r) => r.project_feedback!.testimonial_ok && r.project_feedback!.comment);

  return (
    <>
      <PageHeader title="Reports" subtitle="Delivered projects, ratings and impact" actions={<span />} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Delivered" value={String(rows.length)} note="projects" />
        <Stat label="Average rating" value={avg ? avg.toFixed(1) : "—"} note={`${rated.length} rated`} />
        <Stat label="People reached" value={totalReach.toLocaleString("en-GB")} note="latest figure per project" />
        <Stat label="Quotes we may use" value={String(quotes.length)} note="client said yes" />
      </div>

      <Card title="Projects">
        {rows.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {rows.map((r) => {
              const done = r.impact_checkins.filter((c) => c.status === "answered").length;
              return (
                <li key={r.id}>
                  <Link href={`/projects/${r.id}/impact`} className="flex flex-wrap items-center justify-between gap-3 py-3 hover:underline">
                    <span className="min-w-0">
                      <span className="block font-semibold">{r.title}</span>
                      <span className="block text-sm text-muted">{r.organisations?.name} · {STAGES[r.stage]}</span>
                    </span>
                    <span className="flex items-center gap-4 text-sm">
                      <span className="text-amber">{r.project_feedback ? "★".repeat(r.project_feedback.rating) : <span className="text-muted">Not rated</span>}</span>
                      <span className="text-muted">{done} of {r.impact_checkins.length || 3} check-ins</span>
                      <span className="w-24 text-right font-semibold">{reachOf(r) ? `${reachOf(r).toLocaleString("en-GB")} reached` : "—"}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty>Projects appear here once their files are delivered.</Empty>
        )}
      </Card>

      {quotes.length > 0 && (
        <Card title="Quotes we may use" className="mt-4">
          <ul className="flex flex-col gap-4">
            {quotes.map((r) => (
              <li key={r.id}>
                <blockquote className="text-[15px] text-body">“{r.project_feedback!.comment}”</blockquote>
                <p className="mt-1 text-sm font-semibold">{r.organisations?.name} · {r.title}</p>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
