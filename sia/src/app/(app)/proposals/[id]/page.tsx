import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getPerson } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { type Proposal } from "@/lib/pipeline";
import { Card, PageHeader } from "@/components/ui";
import { ProposalSummary } from "@/components/ProposalSummary";
import { ProposalEditor } from "./ProposalEditor";

export const metadata: Metadata = { title: "Proposal" };

export default async function ProposalPage({ params }: PageProps<"/proposals/[id]">) {
  const { id } = await params;
  const person = await getPerson();
  const supabase = await createClient();
  // RLS: admin and the project lead see every version; the client sees sent ones.
  const { data } = await supabase.from("proposals").select("*, projects(id, title, organisations(name))").eq("id", id).maybeSingle();
  if (!data) notFound();
  const p = data as Proposal & { projects: { id: string; title: string; organisations: { name: string } | null } };

  // Clients read and respond on their project page.
  if (person.role === "client") redirect(`/projects/${p.projects.id}`);

  const { data: canEdit } = await supabase.rpc("is_project_lead", { p_project: p.projects.id });
  const editable = p.status === "draft" && canEdit === true;

  return (
    <>
      <Link href={`/projects/${p.projects.id}`} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-blue">
        ← {p.projects.title}
      </Link>
      <PageHeader
        title={editable ? "Edit proposal" : "Proposal"}
        subtitle={`${p.reference} · version ${p.version} · ${p.projects.organisations?.name ?? ""}`}
        actions={<span />}
      />
      {editable ? (
        <ProposalEditor
          proposal={{
            id: p.id,
            title: p.title,
            summary: p.summary ?? "",
            deliverables: p.deliverables.join("\n"),
            shootDays: p.shoot_days != null ? String(p.shoot_days) : "",
            shootLocation: p.shoot_location ?? "",
            fee: p.fee_kobo != null ? (p.fee_kobo / 100).toLocaleString("en-NG") : "",
            depositPercent: p.deposit_percent,
            validUntil: p.valid_until ?? "",
          }}
        />
      ) : (
        <Card>
          <h2 className="text-xl font-bold">{p.title}</h2>
          {p.summary && <p className="mt-2 mb-4 leading-relaxed text-body">{p.summary}</p>}
          <ProposalSummary p={p} showFee />
          {p.sent_at && (
            <p className="mt-4 text-sm text-muted">
              Sent {new Date(p.sent_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
              {p.first_viewed_at ? ` · first opened ${new Date(p.first_viewed_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : " · not opened yet"}
              {p.responded_at ? ` · answered ${new Date(p.responded_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}
            </p>
          )}
        </Card>
      )}
    </>
  );
}
