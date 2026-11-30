import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { naira, TZ } from "@/lib/format";
import { nairaFull } from "@/lib/pipeline";
import { Card, Empty, PageHeader, Stat } from "@/components/ui";
import { NewInvoice } from "./NewInvoice";

export const metadata: Metadata = { title: "Finance" };

const short = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "short" });

export default async function FinancePage() {
  await requireRole("admin");
  const supabase = await createClient();
  const year = new Date().toLocaleDateString("en-CA", { timeZone: TZ }).slice(0, 4);
  const [{ data: invoices }, { data: projects }, { data: lastPayment }] = await Promise.all([
    supabase.from("invoices").select("id, reference, label, kind, amount_kobo, status, due_on, paid_at, created_at, projects(title)").order("created_at", { ascending: false }).limit(50),
    supabase.from("projects").select("id, title, organisations(name)").gte("stage", 3).order("updated_at", { ascending: false }),
    supabase.from("payments").select("provider, paid_at, invoices(reference, kind, projects(title))").order("paid_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const all = (invoices ?? []).filter((i) => i.status !== "void");
  const thisYear = all.filter((i) => i.created_at.startsWith(year));
  const invoiced = thisYear.reduce((s, i) => s + i.amount_kobo, 0);
  const received = thisYear.filter((i) => i.status === "paid").reduce((s, i) => s + i.amount_kobo, 0);
  const outstanding = all.filter((i) => i.status === "sent").reduce((s, i) => s + i.amount_kobo, 0);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: TZ });

  const last = lastPayment as unknown as { provider: string; paid_at: string; invoices: { reference: string; kind: string; projects: { title: string } | null } | null } | null;

  return (
    <>
      <PageHeader title="Finance" subtitle="Invoices and payments" actions={<span />} />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={`Invoiced ${year}`} value={naira(invoiced)} note={`${thisYear.length} invoices`} />
        <Stat label="Received" value={naira(received)} note="Paid this year" />
        <Stat label="Outstanding" value={naira(outstanding)} note="Sent, not yet paid" />
        <Stat label="Average margin" value="—" note="Arrives with project costs" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Card title="Invoices">
          {all.length ? (
            <ul className="flex flex-col divide-y divide-line">
              {all.map((i) => {
                const overdue = i.status === "sent" && i.due_on && i.due_on < today;
                const pill =
                  i.status === "paid"
                    ? { cls: "bg-green-tint text-green", text: `Paid ${short(i.paid_at!)}` }
                    : overdue
                      ? { cls: "bg-amber-tint text-amber", text: `Overdue · ${short(i.due_on!)}` }
                      : { cls: "bg-blue-tint text-blue", text: i.due_on ? `Due ${short(i.due_on)}` : "Sent" };
                return (
                  <li key={i.id}>
                    <Link href={`/invoices/${i.id}`} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-3 hover:underline sm:grid-cols-[150px_1fr_130px_130px]">
                      <span className="font-semibold">{i.reference}</span>
                      <span className="text-sm text-body sm:text-[15px]">
                        {(i.projects as unknown as { title: string } | null)?.title} · {i.kind === "deposit" ? "deposit" : i.kind}
                      </span>
                      <span className="font-semibold sm:text-right">{nairaFull(i.amount_kobo)}</span>
                      <span className={`justify-self-start rounded-full px-2.5 py-1 text-xs font-semibold sm:justify-self-end ${pill.cls}`}>{pill.text}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty>No invoices yet. Deposit invoices are raised automatically when a client signs their agreement.</Empty>
          )}
        </Card>

        <div className="flex flex-col gap-4">
          <NewInvoice projects={(projects ?? []).map((p) => ({ id: p.id, title: p.title, org: (p.organisations as unknown as { name: string } | null)?.name ?? "" }))} />
          {last?.invoices && (
            <p className="flex gap-2 rounded-2xl bg-green-tint px-4 py-3 text-sm text-green">
              <span aria-hidden>✓</span>
              <span>
                {last.invoices.kind === "deposit" ? "Deposit" : "Payment"} received {last.provider === "paystack" ? "by Paystack" : "(recorded by admin)"} on{" "}
                {short(last.paid_at)} for <strong>{last.invoices.projects?.title}</strong>
                {last.invoices.kind === "deposit" ? ". Gate 2 cleared and the project moved to In production." : "."}
              </span>
            </p>
          )}
        </div>
      </div>
    </>
  );
}
