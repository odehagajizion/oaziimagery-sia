import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { STAGES } from "@/lib/format";
import { Card, Empty, PageHeader } from "@/components/ui";
import { NewProposal } from "../../projects/[id]/NewProposal";

export const metadata: Metadata = { title: "New proposal" };

// "New proposal" from the pipeline: pick the project, then the template.
export default async function NewProposalPage() {
  const person = await requireRole("admin", "team_lead");
  const supabase = await createClient();
  const [{ data: projects }, { data: proposals }, { data: templates }] = await Promise.all([
    supabase.from("projects").select("id, title, stage, organisations(name)").lte("stage", 2).order("updated_at", { ascending: false }),
    supabase.from("proposals").select("project_id, status"),
    supabase.from("templates").select("id, name").eq("active", true).order("name"),
  ]);
  // Projects with no open proposal; a team lead sees only the ones they lead.
  const open = new Set((proposals ?? []).filter((p) => p.status === "draft" || p.status === "sent" || p.status === "accepted").map((p) => p.project_id));
  let led: Set<string> | null = null;
  if (person.role !== "admin") {
    const { data: mine } = await supabase.from("project_members").select("project_id").eq("person_id", person.id).eq("role", "lead");
    led = new Set((mine ?? []).map((m) => m.project_id as string));
  }
  const candidates = (projects ?? []).filter((p) => !open.has(p.id) && (!led || led.has(p.id)));

  return (
    <>
      <Link href="/pipeline" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-blue">
        ← Pipeline
      </Link>
      <PageHeader title="New proposal" subtitle="Pick the project, then the template to start from" actions={<span />} />
      <Card>
        {candidates.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {candidates.map((p) => (
              <li key={p.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="font-semibold">{p.title}</div>
                  <div className="text-sm text-muted">
                    {(p.organisations as unknown as { name: string } | null)?.name} · {STAGES[p.stage]}
                  </div>
                </div>
                <div className="sm:w-80">
                  <NewProposal projectId={p.id} templates={templates ?? []} label="Write proposal" />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Every project at Discovery call already has a proposal. Confirm a discovery call in Enquiries to add one.</Empty>
        )}
      </Card>
    </>
  );
}
