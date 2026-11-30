import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { Card, Empty, PageHeader } from "@/components/ui";
import { JOB_LABEL, JOB_TONE } from "./status";

export const metadata: Metadata = { title: "Editing jobs" };

type Row = {
  id: string; status: string; due_on: string | null; updated_at: string;
  deliverables: { title: string; format: string | null } | null;
  projects: { id: string; title: string } | null;
  people: { full_name: string } | null;
};

// Editors see only their own jobs (the access rules decide); OAZI staff see
// the jobs on projects they work on.
export default async function JobsPage() {
  const person = await requireRole("admin", "team_lead", "member", "editor");
  const supabase = await createClient();
  const { data } = await supabase
    .from("edit_jobs")
    .select("id, status, due_on, updated_at, deliverables(title, format), projects(id, title), people:editor_id(full_name)")
    .order("updated_at", { ascending: false })
    .limit(200);
  const rows = (data ?? []) as unknown as Row[];
  const open = rows.filter((r) => r.status !== "approved");
  const done = rows.filter((r) => r.status === "approved");
  const editor = person.role === "editor";

  return (
    <>
      <PageHeader
        title={editor ? "My editing jobs" : "Editing"}
        subtitle={editor ? "Briefs, footage and your review links" : "Every cut in progress, and who has it"}
        actions={<span />}
      />
      <Card title={`In progress · ${open.length}`}>
        {open.length ? <JobList rows={open} showEditor={!editor} /> : <Empty>{editor ? "No jobs right now. You'll get an email when you're briefed." : "No edits in progress."}</Empty>}
      </Card>
      {done.length > 0 && (
        <Card title={`Approved · ${done.length}`} className="mt-4">
          <JobList rows={done} showEditor={!editor} />
        </Card>
      )}
    </>
  );
}

function JobList({ rows, showEditor }: { rows: Row[]; showEditor: boolean }) {
  return (
    <ul className="flex flex-col divide-y divide-line">
      {rows.map((r) => (
        <li key={r.id}>
          <Link href={`/jobs/${r.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3 hover:underline">
            <span className="min-w-0">
              <span className="block font-semibold">{r.deliverables?.title}</span>
              <span className="block text-sm text-muted">
                {[r.projects?.title, showEditor && r.people?.full_name, r.due_on && `due ${new Date(r.due_on).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${JOB_TONE[r.status] ?? ""}`}>{JOB_LABEL[r.status] ?? r.status}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
