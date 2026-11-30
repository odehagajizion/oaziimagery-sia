import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { TZ } from "@/lib/format";
import { Card, Empty, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Contracts" };

const STATUS: Record<string, { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-line text-muted" },
  sent: { label: "Waiting for client", cls: "bg-blue-tint text-blue" },
  signed: { label: "Fully signed", cls: "bg-green-tint text-green" },
  void: { label: "Cancelled", cls: "bg-red-tint text-red" },
};
const short = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" }) : "—");

// RLS shows admins every agreement and leads the ones on their projects.
export default async function ContractsPage() {
  await requireRole("admin", "team_lead");
  const supabase = await createClient();
  const { data } = await supabase
    .from("contracts")
    .select("id, reference, title, status, sent_at, completed_at, opened_at, projects(organisations(name))")
    .order("created_at", { ascending: false });
  const rows = data ?? [];

  return (
    <>
      <PageHeader title="Contracts" subtitle="Service agreements and their signing records" actions={<span />} />
      <Card>
        {rows.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {rows.map((c) => (
              <li key={c.id}>
                <Link href={`/agreements/${c.id}`} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-3 hover:underline sm:grid-cols-[160px_1fr_180px_150px]">
                  <span className="font-semibold">{c.reference}</span>
                  <span className="text-[15px]">
                    {c.title}
                    <span className="block text-sm text-muted">
                      {(c.projects as unknown as { organisations: { name: string } | null } | null)?.organisations?.name}
                    </span>
                  </span>
                  <span className="text-sm text-muted sm:text-right">
                    {c.completed_at ? `Signed ${short(c.completed_at)}` : c.sent_at ? `Sent ${short(c.sent_at)}${c.opened_at ? " · opened" : ""}` : "Not sent"}
                  </span>
                  <span className={`justify-self-start rounded-full px-2.5 py-1 text-xs font-semibold sm:justify-self-end ${STATUS[c.status]!.cls}`}>{STATUS[c.status]!.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No agreements yet. Prepare one from a project once the client accepts its proposal.</Empty>
        )}
      </Card>
    </>
  );
}
