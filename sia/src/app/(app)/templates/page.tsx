import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { naira } from "@/lib/format";
import { Empty, PageHeader } from "@/components/ui";
import { TemplateForm } from "./TemplateForm";

export const metadata: Metadata = { title: "Templates" };

type Template = {
  id: string;
  name: string;
  service: string | null;
  summary: string | null;
  deliverables: string[];
  shoot_days: number | null;
  fee_kobo: number | null;
  deposit_percent: number;
  active: boolean;
};

export default async function TemplatesPage({ searchParams }: PageProps<"/templates">) {
  await requireRole("admin");
  const params = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("templates").select("*").order("active", { ascending: false }).order("name");
  const templates = (data ?? []) as Template[];
  const editing = params.id === "new" ? "new" : templates.find((t) => t.id === params.id);

  return (
    <>
      <PageHeader
        title="Templates"
        subtitle="Standard scopes that proposals start from"
        actions={
          <Link href="/templates?id=new" className="inline-flex h-11 items-center rounded-xl bg-blue px-4 font-semibold text-white">
            New template
          </Link>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
        <section aria-label="Templates" className={`self-start rounded-2xl border border-line bg-white p-3 ${editing ? "hidden lg:block" : ""}`}>
          {templates.length ? (
            <ul className="flex flex-col gap-1">
              {templates.map((t) => {
                const on = editing !== "new" && editing?.id === t.id;
                return (
                  <li key={t.id}>
                    <Link
                      href={`/templates?id=${t.id}`}
                      aria-current={on ? "true" : undefined}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 ${on ? "border-blue" : "border-transparent hover:bg-paper"}`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{t.name}</span>
                        <span className="block truncate text-sm text-muted">
                          {t.deliverables.length} deliverables{t.fee_kobo != null ? ` · from ${naira(t.fee_kobo)}` : ""}
                        </span>
                      </span>
                      {!t.active && <span className="rounded-full bg-line px-2.5 py-1 text-xs font-semibold text-muted">Off</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty>No templates yet.</Empty>
          )}
        </section>

        {editing ? (
          <TemplateForm
            key={editing === "new" ? "new" : editing.id}
            template={
              editing === "new"
                ? null
                : {
                    id: editing.id,
                    name: editing.name,
                    service: editing.service ?? "",
                    summary: editing.summary ?? "",
                    deliverables: editing.deliverables.join("\n"),
                    shootDays: editing.shoot_days != null ? String(editing.shoot_days) : "",
                    fee: editing.fee_kobo != null ? (editing.fee_kobo / 100).toLocaleString("en-NG") : "",
                    depositPercent: editing.deposit_percent,
                    active: editing.active,
                  }
            }
          />
        ) : (
          <section className="hidden rounded-2xl border border-line bg-white p-6 lg:block">
            <Empty>Pick a template to edit it, or start a new one. Changes apply to new proposals only; sent proposals keep what they said.</Empty>
          </section>
        )}
      </div>
    </>
  );
}
