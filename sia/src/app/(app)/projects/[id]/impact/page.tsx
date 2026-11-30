import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPerson } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { daysAgo } from "@/lib/format";
import { Card, Empty } from "@/components/ui";
import { CheckinForm } from "../Aftercare";
import { PrintButton } from "./PrintButton";

export const metadata: Metadata = { title: "Impact report" };

type Checkin = {
  id: string; day: number; due_on: string; status: string; people_reached: number | null; views: number | null;
  outcome: string | null; story: string | null; link: string | null; answered_at: string | null;
};

const longDay = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const num = (n: number | null) => (n == null ? "—" : n.toLocaleString("en-GB"));

// One page per project: what was made, how the client rated it, and what
// changed at day 30, 60 and 90. Printable. Clients and OAZI people see it;
// partner editors do not (the access rules return nothing for them).
export default async function ImpactPage({ params }: PageProps<"/projects/[id]/impact">) {
  const { id } = await params;
  const person = await getPerson();
  if (person.role === "editor") notFound();
  const supabase = await createClient();

  const { data: project } = await supabase.from("projects").select("id, title, service, stage, organisations(name)").eq("id", id).maybeSingle();
  if (!project) notFound();

  const [{ data: deliverables }, { data: feedback }, { data: checkins }, { data: lead }] = await Promise.all([
    supabase.from("deliverables").select("id, title, format, final_url, delivered_at").eq("project_id", id).not("delivered_at", "is", null).order("delivered_at"),
    supabase.from("project_feedback").select("rating, comment, testimonial_ok, created_at").eq("project_id", id).maybeSingle(),
    supabase.from("impact_checkins").select("id, day, due_on, status, people_reached, views, outcome, story, link, answered_at").eq("project_id", id).order("day"),
    supabase.rpc("is_project_lead", { p_project: id }),
  ]);
  const list = (checkins ?? []) as Checkin[];
  const answered = list.filter((c) => c.status === "answered");
  const reach = Math.max(0, ...answered.map((c) => c.people_reached ?? 0));
  const views = Math.max(0, ...answered.map((c) => c.views ?? 0));
  const org = (project.organisations as unknown as { name: string } | null)?.name ?? "";
  const deliveredOn = (deliverables ?? []).at(-1)?.delivered_at ?? null;
  const isClient = person.role === "client";
  // Leads can record results after a phone call, once a check-in is due.
  const soon = daysAgo(-7).slice(0, 10);
  const canRecord = (c: Checkin) => c.status !== "answered" && (lead === true || (isClient && c.status === "sent")) && c.due_on <= soon;

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3 print:hidden">
        <Link href={`/projects/${id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-blue">← {project.title}</Link>
        <PrintButton />
      </div>

      <header className="mb-6">
        <p className="text-xs font-bold tracking-[0.14em] text-blue">OAZI IMAGERY · IMPACT REPORT</p>
        <h1 className="mt-1 text-[30px] font-bold tracking-tight">{project.title}</h1>
        <p className="mt-1 text-muted">{[org, project.service, deliveredOn && `Delivered ${longDay(deliveredOn)}`].filter(Boolean).join(" · ")}</p>
      </header>

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Figure label="People reached" value={answered.length ? num(reach) : "—"} />
        <Figure label="Views" value={answered.length ? num(views) : "—"} />
        <Figure label="Client rating" value={feedback ? `${feedback.rating} / 5` : "—"} />
        <Figure label="Check-ins answered" value={`${answered.length} of ${list.length || 3}`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card title="Results over time">
          {list.length ? (
            <ol className="flex flex-col gap-4">
              {list.map((c) => (
                <li key={c.id} className="border-l-2 border-blue pl-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-bold">Day {c.day}</h3>
                    <span className="text-sm text-muted">
                      {c.status === "answered" ? `Shared ${longDay(c.answered_at!)}` : c.status === "sent" ? "Waiting for the client" : `Due ${longDay(c.due_on)}`}
                    </span>
                  </div>
                  {c.status === "answered" ? (
                    <div className="mt-1 text-[15px]">
                      <p className="text-body">
                        {num(c.people_reached)} people reached · {num(c.views)} views
                      </p>
                      {c.outcome && <p className="mt-1 whitespace-pre-line">{c.outcome}</p>}
                      {c.story && <p className="mt-1 whitespace-pre-line italic text-body">{c.story}</p>}
                      {c.link && (
                        <a href={c.link} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-sm font-semibold text-blue underline print:no-underline">
                          {c.link}
                        </a>
                      )}
                    </div>
                  ) : canRecord(c) ? (
                    <div className="mt-3 print:hidden">
                      {!isClient && <p className="mb-2 text-sm text-muted">Spoke to the client? Record their answers here.</p>}
                      <CheckinForm projectId={id} checkinId={c.id} day={c.day} />
                    </div>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : (
            <Empty>Check-ins are scheduled when every file is delivered.</Empty>
          )}
        </Card>

        <div className="flex flex-col gap-4">
          <Card title="What we made">
            {(deliverables ?? []).length ? (
              <ul className="flex flex-col divide-y divide-line text-[15px]">
                {(deliverables ?? []).map((d) => (
                  <li key={d.id} className="py-2">
                    <span className="block font-semibold">{d.title}</span>
                    <span className="block text-sm text-muted">{[d.format, d.delivered_at && `delivered ${longDay(d.delivered_at)}`].filter(Boolean).join(" · ")}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>Nothing delivered yet.</Empty>
            )}
          </Card>
          <Card title="In the client's words">
            {feedback ? (
              <>
                <p className="text-2xl tracking-widest text-amber" aria-label={`${feedback.rating} out of 5`}>
                  {"★".repeat(feedback.rating)}
                  <span className="text-line-2">{"★".repeat(5 - feedback.rating)}</span>
                </p>
                {feedback.comment && <blockquote className="mt-2 text-body">“{feedback.comment}”</blockquote>}
                {!isClient && (
                  <p className={`mt-2 text-xs font-semibold ${feedback.testimonial_ok ? "text-green" : "text-muted"}`}>
                    {feedback.testimonial_ok ? "May be quoted publicly" : "Not for public use"}
                  </p>
                )}
              </>
            ) : (
              <Empty>No rating yet.</Empty>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <div className="text-sm text-muted">{label}</div>
      <div className="mt-1 text-2xl font-bold tracking-tight">{value}</div>
    </div>
  );
}
