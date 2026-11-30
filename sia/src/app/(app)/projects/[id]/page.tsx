import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPerson, initials } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { slotLabel, STAGES } from "@/lib/format";
import { nairaFull, nextStep, PROPOSAL_LABEL, type BoardProject, type Proposal } from "@/lib/pipeline";
import { Card, Empty, PageHeader } from "@/components/ui";
import { Icons } from "@/components/icons";
import { MovePanel } from "../../pipeline/MovePanel";
import { ProposalSummary, Row } from "@/components/ProposalSummary";
import { NewProposal } from "./NewProposal";
import { ProposalResponse } from "./ProposalResponse";
import { PrepareAgreement } from "./PrepareAgreement";
import { Costs, Deliverables, Shoots, StatusTag, Tasks, TeamEditor, type Cost, type Deliverable, type JobSummary, type Shoot, type Task } from "./Production";
import { ClientReview } from "../../jobs/JobActions";
import { CheckinForm, RateWork } from "./Aftercare";

export const metadata: Metadata = { title: "Project" };

export default async function ProjectPage({ params }: PageProps<"/projects/[id]">) {
  const { id } = await params;
  const person = await getPerson();
  const supabase = await createClient();

  // RLS returns nothing for projects this person may not see.
  const { data: project } = await supabase
    .from("projects")
    .select("id, title, service, brief, stage, due_on, agreement_signed_at, deposit_paid_at, created_at, organisations(name)")
    .eq("id", id)
    .maybeSingle();
  if (!project) notFound();

  const [{ data: proposals }, { data: fee }, { data: members }, { data: events }, { data: contracts }, { data: invoices }, { data: deliverables }, { data: shoots }] = await Promise.all([
    supabase.from("proposals").select("*").eq("project_id", id).order("version", { ascending: false }),
    supabase.from("project_finance").select("fee_kobo").eq("project_id", id).maybeSingle(),
    supabase.from("project_members").select("role, people(id, full_name, title)").eq("project_id", id),
    supabase.from("stage_events").select("from_stage, to_stage, note, created_at").eq("project_id", id).order("created_at", { ascending: false }),
    supabase.from("contracts").select("id, reference, status, sent_at, completed_at").eq("project_id", id).neq("status", "void").order("created_at", { ascending: false }),
    supabase.from("invoices").select("id, reference, label, amount_kobo, status, due_label, paid_at").eq("project_id", id).neq("status", "void").order("created_at"),
    supabase.from("deliverables").select("id, title, format, due_on, status, final_url").eq("project_id", id).order("position").order("created_at"),
    supabase.from("shoots").select("id, title, starts_at, location, notes, status").eq("project_id", id).order("starts_at"),
  ]);
  const production = project.stage >= 3;
  const agreement = (contracts ?? [])[0] ?? null;
  const org = (project.organisations as unknown as { name: string } | null)?.name ?? "";
  const latest = ((proposals ?? []) as Proposal[]).find((p) => p.status !== "withdrawn") ?? null;
  const team = (members ?? []).map((m) => ({ role: m.role as string, ...(m.people as unknown as { id: string; full_name: string; title: string | null }) }));
  const lead = team.find((m) => m.role === "lead");

  if (person.role === "client") {
    return (
      <ClientProject
        project={project}
        org={org}
        proposal={latest}
        agreement={agreement}
        invoices={invoices ?? []}
        deliverables={production ? ((deliverables ?? []) as Deliverable[]) : []}
        shoots={production ? ((shoots ?? []) as Shoot[]).filter((s) => s.status !== "cancelled") : []}
      />
    );
  }

  const isLead = person.role === "admin" || lead?.id === person.id;
  const board: BoardProject = {
    id: project.id,
    title: project.title,
    stage: project.stage,
    org,
    leadName: lead?.full_name ?? null,
    fee: fee?.fee_kobo ?? null,
    agreementSigned: Boolean(project.agreement_signed_at),
    depositPaid: Boolean(project.deposit_paid_at),
    proposal: latest ? { id: latest.id, status: latest.status, view_count: latest.view_count } : null,
  };
  const step = nextStep(board);
  const [{ data: templates }, { data: tasks }, { data: costs }, { data: people }, { data: jobs }] = await Promise.all([
    isLead ? supabase.from("templates").select("id, name").eq("active", true).order("name") : Promise.resolve({ data: [] }),
    production
      ? supabase.from("tasks").select("id, title, assignee_id, due_on, done_at, shoot_id").eq("project_id", id).order("position").order("created_at")
      : Promise.resolve({ data: [] }),
    production && isLead
      ? supabase.from("costs").select("id, label, category, amount_kobo, spent_on, people!costs_logged_by_fkey(full_name)").eq("project_id", id).order("spent_on", { ascending: false })
      : Promise.resolve({ data: [] }),
    isLead ? supabase.rpc("assignable_people", { p_project: id }) : Promise.resolve({ data: [] }),
    production
      ? supabase.from("edit_jobs").select("id, deliverable_id, status, people:editor_id(full_name)").eq("project_id", id)
      : Promise.resolve({ data: [] }),
  ]);
  const jobRows: JobSummary[] = ((jobs ?? []) as unknown as { id: string; deliverable_id: string; status: string; people: { full_name: string } | null }[]).map(
    ({ people: ed, ...j }) => ({ ...j, editor_name: ed?.full_name ?? null }),
  );
  const costRows: Cost[] = ((costs ?? []) as unknown as (Omit<Cost, "logged_by_name"> & { people: { full_name: string } | null })[]).map(
    ({ people: who, ...c }) => ({ ...c, logged_by_name: who?.full_name ?? null }),
  );
  const shootRows = (shoots ?? []) as Shoot[];

  return (
    <>
      <Link href="/pipeline" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-blue">
        ← Pipeline
      </Link>
      <PageHeader
        title={project.title}
        subtitle={`${org}${lead ? ` · Lead: ${lead.full_name}` : ""}`}
        actions={
          <span className="flex flex-wrap items-center gap-2">
            {project.stage >= 6 && person.role !== "editor" && (
              <Link href={`/projects/${project.id}/impact`} className="rounded-full border border-line-2 bg-white px-3 py-1.5 text-sm font-semibold hover:border-ink">
                Impact report
              </Link>
            )}
            <span className="rounded-full bg-blue-tint px-3 py-1.5 text-sm font-semibold text-blue">{STAGES[project.stage]}</span>
          </span>
        }
      />

      <Stepper stage={project.stage} />

      {step && <MovePanel projectId={project.id} title={project.title} step={step} canMove={isLead} isAdmin={person.role === "admin"} />}

      {production && (
        <section aria-labelledby="production" className="mt-4">
          <h2 id="production" className="mb-3 text-xl font-bold tracking-tight">
            Production
          </h2>
          <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
            <div className="flex flex-col gap-4">
              <Card title="Tasks">
                <Tasks projectId={project.id} items={(tasks ?? []) as Task[]} team={team} shoots={shootRows} canPlan={isLead} me={person.id} />
              </Card>
              <Card title="Shoot days">
                <Shoots projectId={project.id} items={shootRows} canPlan={isLead} />
              </Card>
            </div>
            <div className="flex flex-col gap-4">
              <Card title="Deliverables">
                <Deliverables projectId={project.id} items={(deliverables ?? []) as Deliverable[]} canPlan={isLead} jobs={jobRows} team={team} />
              </Card>
              {isLead && (
                <Card title="Costs">
                  <Costs projectId={project.id} items={costRows} fee={fee?.fee_kobo ?? null} shoots={shootRows} />
                </Card>
              )}
            </div>
          </div>
        </section>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <div className="flex flex-col gap-4">
          <Card title="Proposal">
            {latest ? (
              <ProposalSummary p={latest} showFee />
            ) : (
              <Empty>No proposal yet.</Empty>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {latest && (
                <Link href={`/proposals/${latest.id}`} className="inline-flex h-10 items-center rounded-xl border border-line-2 bg-white px-4 text-sm font-semibold">
                  {latest.status === "draft" && isLead ? "Edit draft" : "Open proposal"}
                </Link>
              )}
              {isLead && (!latest || latest.status === "declined") && project.stage <= 2 && (
                <NewProposal projectId={project.id} templates={templates ?? []} label={latest ? "Write a new version" : "Write proposal"} />
              )}
            </div>
          </Card>

          <Card title="Service agreement">
            {agreement ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-semibold">{agreement.reference}</div>
                  <div className="text-sm text-muted">
                    {agreement.status === "signed"
                      ? `Fully signed ${new Date(agreement.completed_at!).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`
                      : agreement.status === "sent"
                        ? "Sent, waiting for the client to sign"
                        : "Draft, not sent yet"}
                  </div>
                </div>
                <Link href={`/agreements/${agreement.id}`} className="inline-flex h-10 items-center rounded-xl border border-line-2 bg-white px-4 text-sm font-semibold">
                  {agreement.status === "draft" ? "Review and send" : "Open agreement"}
                </Link>
              </div>
            ) : latest?.status === "accepted" && isLead ? (
              <PrepareAgreement projectId={project.id} />
            ) : (
              <Empty>The agreement is prepared once the client accepts the proposal.</Empty>
            )}
          </Card>

          {person.role === "admin" && (invoices ?? []).length > 0 && (
            <Card title="Invoices">
              <ul className="flex flex-col divide-y divide-line">
                {invoices!.map((i) => (
                  <li key={i.id}>
                    <Link href={`/invoices/${i.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 hover:underline">
                      <span className="text-[15px]">
                        <strong>{i.reference}</strong> · {i.label}
                      </span>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${i.status === "paid" ? "bg-green-tint text-green" : "bg-amber-tint text-amber"}`}>
                        {nairaFull(i.amount_kobo)} · {i.status === "paid" ? "Paid" : "Due"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card title="Brief">
            <dl className="grid gap-3 text-[15px] sm:grid-cols-2">
              <Fact label="Service" value={project.service ?? "Not set"} />
              <Fact label="Due" value={project.due_on ? new Date(project.due_on).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "Not set"} />
              {fee && <Fact label="Fee" value={fee.fee_kobo != null ? nairaFull(fee.fee_kobo) : "Not set"} />}
              <Fact label="Agreement" value={project.agreement_signed_at ? "Signed" : "Not signed yet"} />
            </dl>
            {project.brief && <p className="mt-4 whitespace-pre-line leading-relaxed text-body">{project.brief}</p>}
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card title="Team">
            {isLead ? (
              <TeamEditor
                projectId={project.id}
                team={team}
                people={(people ?? []) as { id: string; full_name: string; role: string; title: string | null }[]}
                isAdmin={person.role === "admin"}
              />
            ) : team.length ? (
              <ul className="flex flex-col gap-3">
                {team.map((m) => (
                  <li key={m.id} className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-cream text-xs font-bold">{initials(m.full_name)}</span>
                    <div className="leading-tight">
                      <div className="font-semibold">{m.full_name}</div>
                      <div className="text-sm text-muted capitalize">{m.role}</div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No one assigned yet.</Empty>
            )}
          </Card>

          <Card title="History">
            <ol className="flex flex-col gap-3 text-sm">
              {(events ?? []).map((e, i) => (
                <li key={i} className="border-l-2 border-line pl-3">
                  <div className="font-semibold">
                    {e.from_stage === e.to_stage ? STAGES[e.to_stage] : `${STAGES[e.from_stage ?? 0]} → ${STAGES[e.to_stage]}`}
                  </div>
                  {e.note && <div className="text-body">{e.note}</div>}
                  <div className="text-muted">{slotLabel(e.created_at)}</div>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </>
  );
}

function Stepper({ stage }: { stage: number }) {
  return (
    <ol aria-label="Journey" className="-mx-4 mb-2 flex gap-1 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
      {STAGES.map((s, i) => (
        <li
          key={s}
          aria-current={i === stage ? "step" : undefined}
          className={`flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold ${
            i === stage ? "bg-blue text-white" : i < stage ? "bg-blue-tint text-blue" : "bg-white text-muted"
          }`}
        >
          {(i === 3 || i === 4) && <Icons.lock width={11} height={11} />}
          {s}
        </li>
      ))}
    </ol>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}

// The client's view of their project: plain progress and their proposal.
type ClientAgreement = { id: string; reference: string; status: string; completed_at: string | null } | null;
type ClientInvoice = { id: string; reference: string; label: string; amount_kobo: number; status: string; due_label: string | null; paid_at: string | null };

async function ClientProject({
  project,
  org,
  proposal,
  agreement,
  invoices,
  deliverables,
  shoots,
}: {
  project: { id: string; title: string; stage: number };
  org: string;
  proposal: Proposal | null;
  agreement: ClientAgreement;
  invoices: ClientInvoice[];
  deliverables: Deliverable[];
  shoots: Shoot[];
}) {
  const toPay = invoices.find((i) => i.status === "sent");
  // Cuts sent to this client (the access rules only return those).
  const supabaseClient = await createClient();
  const { data: cutRows } = await supabaseClient
    .from("versions")
    .select("id, number, review_url, status, client_note, sent_at, deliverables(title)")
    .eq("project_id", project.id)
    .order("sent_at", { ascending: false });
  const cuts = (cutRows ?? []) as unknown as { id: string; number: number; review_url: string; status: string; client_note: string | null; sent_at: string; deliverables: { title: string } | null }[];
  const toReview = cuts.filter((c) => c.status === "sent_to_client");
  const pastCuts = cuts.filter((c) => c.status !== "sent_to_client" && c.status !== "superseded");
  if (proposal && proposal.status === "sent") {
    const supabase = await createClient();
    await supabase.rpc("record_proposal_view", { p_proposal: proposal.id });
  }
  const deposit = proposal?.fee_kobo != null ? Math.round((proposal.fee_kobo * proposal.deposit_percent) / 100) : null;
  const delivered = project.stage >= 6;
  const [{ data: feedback }, { data: openCheckins }] = delivered
    ? await Promise.all([
        supabaseClient.from("project_feedback").select("rating, comment, testimonial_ok").eq("project_id", project.id).maybeSingle(),
        supabaseClient.from("impact_checkins").select("id, day").eq("project_id", project.id).eq("status", "sent").order("day"),
      ])
    : [{ data: null }, { data: [] }];
  const files = deliverables.filter((d) => d.final_url);

  return (
    <>
      <Link href="/" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-blue">
        ← Your projects
      </Link>
      <PageHeader title={project.title} subtitle={`${org} · Stage ${project.stage + 1} of 8: ${STAGES[project.stage]}`} actions={<span />} />
      <Stepper stage={project.stage} />

      {(openCheckins ?? []).map((ci) => (
        <Card key={ci.id} className="mt-4 border-2 border-blue">
          <p className="text-xs font-bold tracking-[0.12em] text-blue">DAY {ci.day} CHECK-IN</p>
          <h2 className="mb-1 mt-1 text-2xl font-bold tracking-tight">How is {project.title} doing?</h2>
          <p className="mb-4 text-sm text-muted">Share what you know. Rough numbers are fine. This builds your impact report.</p>
          <CheckinForm projectId={project.id} checkinId={ci.id} day={ci.day} />
        </Card>
      ))}

      {files.length > 0 && (
        <Card title="Your files" className="mt-4">
          <ul className="flex flex-col gap-2">
            {files.map((d) => (
              <li key={d.id}>
                <a href={d.final_url!} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between gap-3 rounded-xl border border-line-2 px-4 py-3 hover:border-ink">
                  <span>
                    <span className="block font-semibold">{d.title}</span>
                    {d.format && <span className="block text-sm text-muted">{d.format}</span>}
                  </span>
                  <span className="font-semibold text-blue">Download ↗</span>
                </a>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {delivered && (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Card title={feedback ? "Your rating" : "Rate our work"}>
            <RateWork projectId={project.id} current={feedback ?? null} />
          </Card>
          <Card title="Impact report">
            <p className="text-[15px] text-body">Your deliverables, your rating and the results you share at day 30, 60 and 90, in one page you can print or share.</p>
            <Link href={`/projects/${project.id}/impact`} className="mt-4 inline-flex h-11 items-center rounded-xl border border-line-2 bg-white px-4 text-sm font-semibold hover:border-ink">
              Open the impact report
            </Link>
          </Card>
        </div>
      )}

      {toReview.map((c) => (
        <Card key={c.id} className="mt-4 border-2 border-blue">
          <p className="text-xs font-bold tracking-[0.12em] text-blue">READY FOR YOUR REVIEW</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight">
            {c.deliverables?.title} · version {c.number}
          </h2>
          <a
            href={c.review_url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 flex h-12 items-center justify-center rounded-xl border-2 border-ink bg-white font-semibold"
          >
            ▶ Watch it ↗
          </a>
          <p className="mt-3 text-sm text-muted">Then approve it, or tell us what to change. Either takes one tap.</p>
          <div className="mt-3">
            <ClientReview projectId={project.id} versionId={c.id} />
          </div>
        </Card>
      ))}

      {agreement?.status === "sent" && (
        <Link href={`/agreements/${agreement.id}`} className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-blue px-5 py-4 font-semibold text-white">
          <span>Your service agreement is ready to sign</span>
          <span aria-hidden>→</span>
        </Link>
      )}
      {toPay && (
        <Link href={`/invoices/${toPay.id}`} className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-blue px-5 py-4 font-semibold text-white">
          <span>
            Pay {toPay.label.toLowerCase().includes("deposit") ? "your deposit" : "invoice"} · {nairaFull(toPay.amount_kobo)}
          </span>
          <span aria-hidden>→</span>
        </Link>
      )}
      {agreement?.status === "signed" && (
        <Card className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-semibold">Service agreement · {agreement.reference}</div>
              <div className="text-sm text-muted">Signed by both parties</div>
            </div>
            <Link href={`/agreements/${agreement.id}`} className="inline-flex h-10 items-center rounded-xl border border-line-2 bg-white px-4 text-sm font-semibold">
              View and download
            </Link>
          </div>
          {invoices.length > 0 && (
            <ul className="mt-4 flex flex-col divide-y divide-line border-t border-line pt-2 text-[15px]">
              {invoices.map((i) => (
                <li key={i.id}>
                  <Link href={`/invoices/${i.id}`} className="flex justify-between gap-3 py-2 hover:underline">
                    <span>{i.label}</span>
                    <span className="font-semibold">
                      {nairaFull(i.amount_kobo)} · {i.status === "paid" ? "Paid" : "To pay"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {pastCuts.length > 0 && (
        <Card title="Your reviews" className="mt-4">
          <ul className="flex flex-col divide-y divide-line text-[15px]">
            {pastCuts.map((c) => (
              <li key={c.id} className="py-2.5">
                <div className="flex flex-wrap justify-between gap-2">
                  <a href={c.review_url} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
                    {c.deliverables?.title} v{c.number} ↗
                  </a>
                  <span className={c.status === "approved" ? "font-semibold text-green" : "text-muted"}>
                    {c.status === "approved" ? "Approved" : "Changes requested"}
                  </span>
                </div>
                {c.client_note && <p className="mt-0.5 text-sm text-muted">You wrote: “{c.client_note}”</p>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {(shoots.length > 0 || deliverables.length > 0) && (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Card title="Shoot days">
            {shoots.length ? (
              <ul className="flex flex-col gap-3">
                {shoots.map((s) => (
                  <li key={s.id}>
                    <div className="font-semibold">
                      {s.title}
                      {s.status === "done" ? " · done" : ""}
                    </div>
                    <div className="text-sm text-body">
                      {slotLabel(s.starts_at)}
                      {s.location ? ` · ${s.location}` : ""}
                    </div>
                    {s.notes && <p className="mt-1 whitespace-pre-line text-sm text-muted">{s.notes}</p>}
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>We&apos;ll share the shoot days here once they&apos;re booked.</Empty>
            )}
          </Card>
          <Card title="What we're making">
            {deliverables.length ? (
              <ul className="flex flex-col divide-y divide-line">
                {deliverables.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-2 py-2.5">
                    <span>
                      <span className="block font-semibold">{d.title}</span>
                      {d.format && <span className="block text-sm text-muted">{d.format}</span>}
                    </span>
                    <StatusTag status={d.status} />
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>The list of deliverables appears here as production is planned.</Empty>
            )}
          </Card>
        </div>
      )}

      {proposal ? (
        <Card className="mt-4">
          <p className="text-xs font-bold tracking-[0.12em] text-blue">{proposal.title.toUpperCase()}</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight">
            {proposal.status === "sent" ? "Your proposal is ready to review" : PROPOSAL_LABEL[proposal.status]}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {proposal.reference}
            {proposal.valid_until && proposal.status === "sent"
              ? ` · valid until ${new Date(proposal.valid_until).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`
              : ""}
          </p>
          {proposal.summary && <p className="mt-4 leading-relaxed text-body">{proposal.summary}</p>}

          <h3 className="mt-5 font-semibold">What you get</h3>
          <ul className="mt-2 flex flex-col gap-2">
            {proposal.deliverables.map((d) => (
              <li key={d} className="flex gap-2 text-[15px]">
                <span className="text-green" aria-hidden>
                  ✓
                </span>
                {d}
              </li>
            ))}
          </ul>

          <dl className="mt-5 divide-y divide-line rounded-2xl border border-line px-4 text-[15px]">
            {proposal.shoot_days != null && (
              <Row label="Shoot days" value={`${proposal.shoot_days}${proposal.shoot_location ? ` in ${proposal.shoot_location}` : ""}`} />
            )}
            <Row label="Fee" value={nairaFull(proposal.fee_kobo)} />
            {deposit != null && <Row label="Deposit before production" value={`${proposal.deposit_percent}% · ${nairaFull(deposit)}`} />}
          </dl>

          {proposal.status === "sent" ? (
            <ProposalResponse proposalId={proposal.id} />
          ) : proposal.status === "accepted" ? (
            <p className="mt-5 rounded-xl bg-green-tint px-4 py-3 text-sm font-medium text-green">
              {agreement ? "You accepted this proposal." : "You accepted this proposal. Your service agreement to sign comes next."}
            </p>
          ) : proposal.status === "declined" ? (
            <p className="mt-5 rounded-xl bg-cream px-4 py-3 text-sm text-body">
              You asked for changes: &ldquo;{proposal.client_note}&rdquo;. We&apos;ll send an updated proposal.
            </p>
          ) : null}
        </Card>
      ) : (
        <Card className="mt-4">
          <Empty>We&apos;re preparing your proposal. You&apos;ll get an email when it&apos;s ready to review here.</Empty>
        </Card>
      )}
    </>
  );
}
