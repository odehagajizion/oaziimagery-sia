import { redirect } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { getPerson, initials, type Person } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { greeting, longDate, naira, slotLabel, STAGES, todayRangeWAT } from "@/lib/format";
import { ButtonLink, Card, Empty, PageHeader, Stat } from "@/components/ui";

export const metadata: Metadata = { title: "Overview" };

export default async function OverviewPage() {
  const person = await getPerson();
  // Editors work from their jobs list (UI/UX journey step 8).
  if (person.role === "editor") redirect("/jobs");
  return person.role === "admin" ? <AdminOverview person={person} /> : <MyProjects person={person} />;
}

// Step 2 of the journey: Zion starts the day.
async function AdminOverview({ person }: { person: Person }) {
  const supabase = await createClient();
  const today = todayRangeWAT();
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const [enq, projects, members, outbox, fees] = await Promise.all([
    supabase.from("enquiries").select("id, status, organisation_name, contact_name, services, confirmed_call_at, created_at"),
    supabase.from("projects").select("id, title, stage"),
    supabase.from("project_members").select("person_id, people(full_name)"),
    supabase.from("outbox").select("template, channel").gte("created_at", today.start),
    supabase.from("project_finance").select("project_id, fee_kobo"),
  ]);
  const feeOf = new Map((fees.data ?? []).map((f) => [f.project_id as string, (f.fee_kobo as number | null) ?? 0]));

  const enquiries = enq.data ?? [];
  const proj = projects.data ?? [];
  const fresh = enquiries.filter((e) => e.status === "new");
  const thisMonth = enquiries.filter((e) => new Date(e.created_at) >= monthStart).length;
  const active = proj.filter((p) => p.stage >= 3 && p.stage <= 5);
  const pipelineValue = proj.filter((p) => p.stage >= 1 && p.stage <= 5).reduce((s, p) => s + (feeOf.get(p.id) ?? 0), 0);
  const callsToday = enquiries.filter(
    (e) => e.status === "call_booked" && e.confirmed_call_at && e.confirmed_call_at >= today.start && e.confirmed_call_at <= today.end,
  );

  // Stage 1 (Enquiry) counts new website enquiries; later stages count projects.
  const funnel = STAGES.map((label, i) => ({
    label,
    count: i === 0 ? fresh.length : proj.filter((p) => p.stage === i).length,
  }));
  const maxFunnel = Math.max(1, ...funnel.map((f) => f.count));

  const workload = new Map<string, number>();
  for (const m of members.data ?? []) {
    const name = (m.people as unknown as { full_name: string } | null)?.full_name ?? "Unknown";
    workload.set(name, (workload.get(name) ?? 0) + 1);
  }
  const maxLoad = Math.max(4, ...workload.values());

  const attention = [
    ...fresh.map((e) => ({ kind: "New enquiry", text: `${e.organisation_name ?? e.contact_name}: ${e.services?.[0] ?? "enquiry"}`, href: `/enquiries?id=${e.id}`, cta: "Enquiries" })),
    ...callsToday.map((e) => ({ kind: `Call today ${slotLabel(e.confirmed_call_at).split("· ").pop()}`, text: `${e.organisation_name ?? e.contact_name} discovery call`, href: `/enquiries?id=${e.id}`, cta: "Open" })),
  ];

  const queued = outbox.data ?? [];
  const byTemplate = new Map<string, number>();
  for (const o of queued) byTemplate.set(o.template, (byTemplate.get(o.template) ?? 0) + 1);
  const TEMPLATE_LABEL: Record<string, [string, string]> = {
    booking_confirmation: ["booking confirmation", "booking confirmations"],
    new_enquiry_alert: ["new-enquiry alert", "new-enquiry alerts"],
    call_confirmed: ["call confirmation", "call confirmations"],
    client_invite: ["client invitation", "client invitations"],
    stage_update: ["stage update to a client", "stage updates to clients"],
  };
  const templateLabel = (t: string, n: number) => (TEMPLATE_LABEL[t] ? TEMPLATE_LABEL[t][n === 1 ? 0 : 1] : t);

  return (
    <>
      <PageHeader
        title={`${greeting()}, ${person.full_name.split(" ")[0]}`}
        subtitle={`${longDate()} · ${attention.length} ${attention.length === 1 ? "thing needs" : "things need"} you today`}
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="New enquiries" value={String(fresh.length)} note={`${thisMonth} this month`} />
        <Stat label="Active projects" value={String(active.length)} note="Contracted to review" />
        <Stat label="Pipeline value" value={naira(pipelineValue)} note="Discovery to review" />
        <Stat label="Payments received" value="—" note="Arrives with Finance" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card title="Client journey funnel">
          <Link href="/pipeline" className="-mt-2 mb-3 block text-sm font-semibold text-blue">Open the pipeline →</Link>
          <ul className="flex flex-col gap-2.5">
            {funnel.map((f, i) => (
              <li key={f.label} className="grid grid-cols-[120px_1fr_24px] items-center gap-3 text-[15px] sm:grid-cols-[140px_1fr_24px]">
                <span className="text-body">{f.label}</span>
                <span className="h-2 rounded-full bg-cream">
                  <span
                    className={`block h-2 rounded-full ${i >= 6 ? "bg-green" : "bg-blue"}`}
                    style={{ width: `${f.count ? Math.max(8, (f.count / maxFunnel) * 100) : 0}%` }}
                  />
                </span>
                <span className="text-right font-semibold">{f.count}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Needs your attention">
          {attention.length ? (
            <ul className="flex flex-col divide-y divide-line">
              {attention.slice(0, 6).map((a) => (
                <li key={a.href + a.kind} className="flex items-center justify-between gap-3 py-3 first:pt-0">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-blue">{a.kind}</div>
                    <div className="truncate text-[15px]">{a.text}</div>
                  </div>
                  <ButtonLink href={a.href}>{a.cta}</ButtonLink>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Nothing waiting on you right now.</Empty>
          )}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="Team workload">
          {workload.size ? (
            <ul className="flex flex-col gap-3">
              {[...workload.entries()].map(([name, n]) => (
                <li key={name} className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-cream text-xs font-bold">{initials(name)}</span>
                  <div className="flex-1">
                    <div className="flex justify-between text-sm">
                      <span className="font-semibold">{name}</span>
                      <span className="text-muted">
                        {n} {n === 1 ? "project" : "projects"}
                      </span>
                    </div>
                    <span className="mt-1 block h-1.5 rounded-full bg-cream">
                      <span className={`block h-1.5 rounded-full ${n >= 4 ? "bg-amber" : "bg-blue"}`} style={{ width: `${(n / maxLoad) * 100}%` }} />
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No one is assigned to a project yet. Confirming a discovery call assigns the owner and lead.</Empty>
          )}
        </Card>

        <Card title="Cash position">
          <Empty>Invoices and Paystack payments arrive with the Finance module. Until then, money is tracked as it is today.</Empty>
        </Card>

        <Card title="Automations queued today">
          {byTemplate.size ? (
            <ul className="flex flex-col gap-2">
              {[...byTemplate.entries()].map(([t, n]) => (
                <li key={t} className="rounded-xl bg-blue-tint px-4 py-3 text-sm font-medium text-blue-deep">
                  {n} {templateLabel(t, n)}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No messages queued yet today.</Empty>
          )}
          <p className="mt-3 text-xs text-muted">Messages are queued now and sent once email and WhatsApp are connected.</p>
        </Card>
      </div>
    </>
  );
}

// Team, editors and clients: the projects they can see. RLS decides which.
async function MyProjects({ person }: { person: Person }) {
  const supabase = await createClient();
  const { data } = await supabase.from("projects").select("id, title, stage, due_on, organisations(name)").order("updated_at", { ascending: false });
  const projects = data ?? [];
  const heading = person.role === "editor" ? "My editing jobs" : person.role === "client" ? "Your projects" : "My projects";
  const { data: waiting } = person.role === "client"
    ? await supabase.from("proposals").select("project_id").eq("status", "sent")
    : { data: [] };

  return (
    <>
      <PageHeader title={`${greeting()}, ${person.full_name.split(" ")[0]}`} subtitle={longDate()} actions={<span />} />
      {(waiting ?? []).length > 0 && (
        <Link href={`/projects/${waiting![0]!.project_id}`} className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-blue px-5 py-4 font-semibold text-white">
          <span>Your proposal is ready to review</span>
          <span aria-hidden>→</span>
        </Link>
      )}
      <Card title={heading}>
        {projects.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {projects.map((p) => (
              <li key={p.id} className="py-3 first:pt-0">
                <Link href={`/projects/${p.id}`} className="flex flex-wrap items-center justify-between gap-2 hover:underline">
                  <div>
                    <div className="font-semibold">{p.title}</div>
                    <div className="text-sm text-muted">{(p.organisations as unknown as { name: string } | null)?.name}</div>
                  </div>
                  <span className="rounded-full bg-blue-tint px-3 py-1 text-xs font-semibold text-blue">
                    Stage {p.stage + 1} · {STAGES[p.stage]}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>
            {person.role === "client"
              ? "Your project will appear here once your discovery call is confirmed."
              : "You're not on any projects yet. When you're assigned to one, it will appear here."}
          </Empty>
        )}
      </Card>
      <p className="mt-4 text-sm text-muted">More of SIA, including messages, schedules and delivery links, arrives in the next phases.</p>
    </>
  );
}
