import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPerson } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { nairaFull } from "@/lib/pipeline";
import { Card, PageHeader } from "@/components/ui";
import { PayInvoice } from "./PayInvoice";
import { ReturnCheck } from "./ReturnCheck";
import { ManualPayment } from "./ManualPayment";

export const metadata: Metadata = { title: "Invoice" };

const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "long", year: "numeric" });

export default async function InvoicePage({ params, searchParams }: PageProps<"/invoices/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const person = await getPerson();
  const supabase = await createClient();
  // RLS: admin and the client of the project.
  const { data: inv } = await supabase
    .from("invoices")
    .select("*, projects(id, title, organisations(name)), contracts(fee_kobo, deposit_percent)")
    .eq("id", id)
    .maybeSingle();
  if (!inv) notFound();
  const project = inv.projects as unknown as { id: string; title: string; organisations: { name: string } | null };
  const contract = inv.contracts as unknown as { fee_kobo: number; deposit_percent: number } | null;
  const { data: payments } = await supabase.from("payments").select("provider, reference, amount_kobo, channel, paid_at, note").eq("invoice_id", id).order("paid_at");
  const paid = inv.status === "paid";
  const balance = contract && inv.kind === "deposit" ? contract.fee_kobo - inv.amount_kobo : null;
  const returning = typeof sp.reference === "string" ? sp.reference : typeof sp.trxref === "string" ? sp.trxref : null;

  return (
    <>
      <Link href={`/projects/${project.id}`} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-blue">
        ← {project.title}
      </Link>
      <PageHeader
        title={person.role === "client" && !paid ? (inv.kind === "deposit" ? "Pay deposit" : "Pay invoice") : "Invoice"}
        subtitle={project.organisations?.name ?? ""}
        actions={<span />}
      />
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <Card>
          <p className="text-xs font-bold tracking-[0.12em] text-blue">INVOICE {inv.reference}</p>
          <p className="mt-2 text-4xl font-bold tracking-tight sm:text-5xl">{nairaFull(inv.amount_kobo)}</p>
          <p className="mt-2 text-lg text-muted">{inv.label}</p>
          <dl className="mt-4 divide-y divide-line text-[15px]">
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-muted">{paid ? "Paid" : "Due"}</dt>
              <dd className="text-right font-semibold">
                {paid ? date(inv.paid_at!) : inv.due_label ?? (inv.due_on ? date(inv.due_on) : "On receipt")}
              </dd>
            </div>
            {balance != null && (
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-muted">Balance after delivery</dt>
                <dd className="text-right font-semibold">{nairaFull(balance)}</dd>
              </div>
            )}
          </dl>
        </Card>

        {paid ? (
          <p className="rounded-2xl bg-green-tint px-5 py-4 font-medium text-green">
            ✓ Paid on {date(inv.paid_at!)}. {inv.kind === "deposit" ? "Production is under way." : ""} A receipt was sent by email.
          </p>
        ) : returning ? (
          <ReturnCheck id={id} reference={returning} />
        ) : person.role === "client" ? (
          <PayInvoice id={id} amount={nairaFull(inv.amount_kobo)} />
        ) : null}

        {person.role === "admin" && (
          <Card title="Payments">
            {(payments ?? []).length ? (
              <ul className="flex flex-col divide-y divide-line text-sm">
                {payments!.map((p) => (
                  <li key={p.reference} className="flex flex-wrap justify-between gap-2 py-2">
                    <span>
                      {p.provider === "paystack" ? "Paystack" : "Recorded by admin"} · {p.channel?.replace("_", " ")} · {p.reference}
                      {p.note ? ` · ${p.note}` : ""}
                    </span>
                    <span className="font-semibold">
                      {nairaFull(p.amount_kobo)} · {date(p.paid_at)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">No payments yet. The client pays from their space; Paystack confirms it automatically.</p>
            )}
            {!paid && inv.status !== "void" && <ManualPayment id={id} />}
          </Card>
        )}
      </div>
    </>
  );
}
