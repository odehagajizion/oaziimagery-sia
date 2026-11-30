import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPerson } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { slotLabel } from "@/lib/format";
import { Card, Empty, PageHeader } from "@/components/ui";
import { LeadReview, SubmitVersion } from "../JobActions";
import { JOB_LABEL, JOB_TONE, VERSION_LABEL } from "../status";

export const metadata: Metadata = { title: "Editing job" };

type Version = {
  id: string; number: number; review_url: string; editor_note: string | null; status: string;
  client_note: string | null; sent_at: string | null; responded_at: string | null; created_at: string;
};

// One edit: the brief and footage, every version sent, and the next step
// for whoever is looking (the editor sends cuts; the lead reviews them).
export default async function JobPage({ params }: PageProps<"/jobs/[id]">) {
  const { id } = await params;
  const person = await getPerson();
  if (person.role === "client") notFound();
  const supabase = await createClient();

  const { data: job } = await supabase
    .from("edit_jobs")
    .select("id, project_id, editor_id, brief, footage_url, due_on, status, deliverables(title, format), projects(id, title, organisations(name)), people:editor_id(full_name)")
    .eq("id", id)
    .maybeSingle();
  if (!job) notFound();

  const [{ data: versions }, { data: lead }] = await Promise.all([
    supabase.from("versions").select("id, number, review_url, editor_note, status, client_note, sent_at, responded_at, created_at").eq("job_id", id).order("number", { ascending: false }),
    supabase.rpc("is_project_lead", { p_project: job.project_id }),
  ]);
  const list = (versions ?? []) as Version[];
  const { data: notes } = list.length
    ? await supabase.from("version_notes").select("version_id, note").in("version_id", list.map((v) => v.id))
    : { data: [] };
  const noteFor = (v: string) => (notes ?? []).find((n) => n.version_id === v)?.note ?? null;

  const isLead = lead === true;
  const isEditor = job.editor_id === person.id;
  const d = job.deliverables as unknown as { title: string; format: string | null } | null;
  const pr = job.projects as unknown as { id: string; title: string; organisations: { name: string } | null } | null;
  const editorName = (job.people as unknown as { full_name: string } | null)?.full_name;
  const waiting = list.find((v) => v.status === "submitted");
  const canSend = (isEditor || isLead) && job.status !== "approved" && job.status !== "client_review" && !waiting;

  return (
    <>
      <Link href="/jobs" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-blue">← Editing jobs</Link>
      <PageHeader
        title={d?.title ?? "Edit"}
        subtitle={[pr?.title, pr?.organisations?.name, editorName && `Editor: ${editorName}`].filter(Boolean).join(" · ")}
        actions={<span className={`rounded-full px-3 py-1.5 text-sm font-semibold ${JOB_TONE[job.status] ?? ""}`}>{JOB_LABEL[job.status]}</span>}
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
        <Card title="Brief">
          <p className="whitespace-pre-line leading-relaxed text-body">{job.brief}</p>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-[15px]">
            {d?.format && (<div><dt className="text-xs text-muted">Format</dt><dd className="font-semibold">{d.format}</dd></div>)}
            {job.due_on && (<div><dt className="text-xs text-muted">First cut due</dt><dd className="font-semibold">{new Date(job.due_on).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}</dd></div>)}
          </dl>
          {job.footage_url ? (
            <a href={job.footage_url} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex h-11 items-center rounded-xl border border-line-2 bg-white px-4 text-sm font-semibold hover:border-ink">
              Open the footage ↗
            </a>
          ) : (
            <p className="mt-4 text-sm text-muted">The footage link will be added here.</p>
          )}
          {!isEditor && pr && (
            <Link href={`/projects/${pr.id}`} className="mt-4 block text-sm font-semibold text-blue">Open the project →</Link>
          )}
        </Card>

        <div className="flex flex-col gap-4">
          {waiting && isLead && (
            <Card title={`Review v${waiting.number}`}>
              <a href={waiting.review_url} target="_blank" rel="noopener noreferrer" className="mb-3 inline-flex font-semibold text-blue underline">Watch v{waiting.number} ↗</a>
              {waiting.editor_note && <p className="mb-3 text-sm text-body">Editor: “{waiting.editor_note}”</p>}
              <LeadReview projectId={job.project_id} jobId={job.id} versionId={waiting.id} />
            </Card>
          )}
          {canSend && (
            <Card title={job.status === "changes_requested" ? "Send the next cut" : "Send your cut"}>
              <SubmitVersion projectId={job.project_id} jobId={job.id} next={(list[0]?.number ?? 0) + 1} />
            </Card>
          )}

          <Card title="Versions">
            {list.length ? (
              <ol className="flex flex-col gap-3">
                {list.map((v) => (
                  <li key={v.id} className="rounded-xl border border-line p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <a href={v.review_url} target="_blank" rel="noopener noreferrer" className="font-semibold text-blue underline">v{v.number} ↗</a>
                      <span className="text-xs font-semibold text-muted">{VERSION_LABEL[v.status]} · {slotLabel(v.created_at)}</span>
                    </div>
                    {v.editor_note && <p className="mt-1 text-sm text-body">Editor: “{v.editor_note}”</p>}
                    {noteFor(v.id) && <p className="mt-1 text-sm text-body">Lead: “{noteFor(v.id)}”</p>}
                    {v.client_note && <p className="mt-1 text-sm font-semibold text-red">Client: “{v.client_note}”</p>}
                  </li>
                ))}
              </ol>
            ) : (
              <Empty>No cuts yet.</Empty>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
