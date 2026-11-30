import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { daysAgo, TZ } from "@/lib/format";
import { Card, Empty, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Schedule" };

type ShootRow = {
  id: string; title: string; starts_at: string; location: string | null; status: string;
  projects: { id: string; title: string; organisations: { name: string } | null } | null;
};
type TaskRow = { id: string; title: string; due_on: string | null; projects: { id: string; title: string } | null };

const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ });
const dayLabel = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });

// Shoot days across every project this person can see (the access rules
// decide which), and their own open tasks.
export default async function SchedulePage() {
  const person = await requireRole("admin", "team_lead", "member");
  const supabase = await createClient();
  const from = daysAgo(7);

  const [{ data: shoots }, { data: tasks }] = await Promise.all([
    supabase
      .from("shoots")
      .select("id, title, starts_at, location, status, projects(id, title, organisations(name))")
      .gte("starts_at", from)
      .neq("status", "cancelled")
      .order("starts_at")
      .limit(200),
    supabase
      .from("tasks")
      .select("id, title, due_on, projects(id, title)")
      .eq("assignee_id", person.id)
      .is("done_at", null)
      .order("due_on", { ascending: true, nullsFirst: false })
      .limit(50),
  ]);

  const today = dayKey(daysAgo(0));
  const days = new Map<string, ShootRow[]>();
  for (const s of (shoots ?? []) as unknown as ShootRow[]) {
    const k = dayKey(s.starts_at);
    days.set(k, [...(days.get(k) ?? []), s]);
  }
  const upcoming = [...days.entries()].filter(([k]) => k >= today);
  const recent = [...days.entries()].filter(([k]) => k < today).reverse();

  return (
    <>
      <PageHeader title="Schedule" subtitle="Shoot days and your tasks, in West Africa Time" actions={<span />} />
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card title="Shoot days">
          {upcoming.length ? <DayList days={upcoming} today={today} /> : <Empty>No shoot days booked. Leads book them from a project&apos;s Production section.</Empty>}
          {recent.length > 0 && (
            <details className="mt-5">
              <summary className="cursor-pointer text-sm font-semibold text-muted">Last 7 days</summary>
              <div className="mt-3 opacity-75"><DayList days={recent} today={today} /></div>
            </details>
          )}
        </Card>
        <Card title="My open tasks">
          {(tasks ?? []).length ? (
            <ul className="flex flex-col divide-y divide-line">
              {((tasks ?? []) as unknown as TaskRow[]).map((t) => (
                <li key={t.id}>
                  <Link href={`/projects/${t.projects?.id}`} className="block py-2.5 hover:underline">
                    <span className="block font-semibold">{t.title}</span>
                    <span className={`block text-sm ${t.due_on && t.due_on < today ? "font-semibold text-red" : "text-muted"}`}>
                      {t.projects?.title}
                      {t.due_on ? ` · due ${new Date(t.due_on).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Nothing assigned to you right now.</Empty>
          )}
        </Card>
      </div>
    </>
  );
}

function DayList({ days, today }: { days: [string, ShootRow[]][]; today: string }) {
  return (
    <ol className="flex flex-col gap-5">
      {days.map(([k, list]) => (
        <li key={k}>
          <h3 className="mb-2 text-sm font-bold text-blue">{k === today ? `Today · ${dayLabel(list[0]!.starts_at)}` : dayLabel(list[0]!.starts_at)}</h3>
          <ul className="flex flex-col gap-2">
            {list.map((s) => (
              <li key={s.id}>
                <Link href={`/projects/${s.projects?.id}`} className="flex gap-3 rounded-xl border border-line p-3 hover:border-ink">
                  <span className="w-12 shrink-0 font-bold tabular-nums">{time(s.starts_at)}</span>
                  <span className="min-w-0">
                    <span className="block font-semibold">{s.projects?.title} · {s.title}{s.status === "done" ? " (done)" : ""}</span>
                    <span className="block text-sm text-muted">{[s.projects?.organisations?.name, s.location].filter(Boolean).join(" · ")}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
