import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPerson, initials } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { naira, STAGES } from "@/lib/format";
import { Card, PageHeader } from "@/components/ui";
import { Icons } from "@/components/icons";
import { AgreementEditor } from "./AgreementEditor";
import { SignAndSend } from "./SignAndSend";
import { ClientSign } from "./ClientSign";
import { VoidAgreement as VoidLink } from "./VoidAgreement";
import { recordOpen } from "../actions";

export const metadata: Metadata = { title: "Service agreement" };

type Section = { heading: string; body: string; from_template?: boolean };

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short" });

export default async function AgreementPage({ params }: PageProps<"/agreements/[id]">) {
  const { id } = await params;
  const person = await getPerson();
  const supabase = await createClient();
  // RLS: admin and the lead see it; the client once it is sent.
  const { data: c } = await supabase
    .from("contracts")
    .select("*, projects(id, title, stage, organisations(name))")
    .eq("id", id)
    .maybeSingle();
  if (!c) notFound();
  const project = c.projects as unknown as { id: string; title: string; stage: number; organisations: { name: string } | null };
  const org = project.organisations?.name ?? "";
  const sections = (c.sections ?? []) as Section[];

  const [{ data: sigs }, { data: invoice }] = await Promise.all([
    supabase.from("signatures").select("party, typed_name, signed_at, device, people(full_name)").eq("contract_id", id).order("signed_at"),
    supabase.from("invoices").select("id, reference, amount_kobo, status").eq("contract_id", id).eq("kind", "deposit").maybeSingle(),
  ]);
  const signatures = (sigs ?? []).map((s) => ({
    party: s.party as "oazi" | "client",
    name: (s.people as unknown as { full_name: string } | null)?.full_name ?? s.typed_name,
    signedAt: s.signed_at as string,
    device: s.device as string | null,
  }));
  const deposit = Math.round((c.fee_kobo * c.deposit_percent) / 100);

  // ---------------------------------------------------------------- client
  if (person.role === "client") {
    if (c.status === "sent" && !c.opened_at) await recordOpen(id);
    return (
      <>
        <Link href={`/projects/${project.id}`} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-blue">
          ← {project.title}
        </Link>
        <PageHeader title="Service agreement" subtitle={c.reference} actions={<span />} />
        <div className="mx-auto flex max-w-2xl flex-col gap-4">
          <Card>
            <p className="text-xs font-bold tracking-[0.12em] text-blue">{c.title.toUpperCase()}</p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight">
              {c.status === "signed" ? "Signed by both parties" : c.status === "void" ? "This agreement was cancelled" : "Please review and sign"}
            </h2>
            <p className="mt-1 text-muted">
              {sections.length} sections · about {Math.max(2, Math.round(sections.reduce((n, s) => n + s.body.split(/\s+/).length, 0) / 200))} minutes to read
            </p>
          </Card>
          <Card>
            <ol className="flex flex-col gap-4">
              {sections.map((s, i) => (
                <li key={i} className="flex gap-3">
                  <span className="mt-0.5 text-green" aria-hidden>
                    ✓
                  </span>
                  <details className="group min-w-0 flex-1">
                    <summary className="cursor-pointer list-none">
                      <span className="block font-semibold">{s.heading}</span>
                      <span className="block truncate text-sm text-muted group-open:hidden">{s.body}</span>
                    </summary>
                    <p className="mt-1 whitespace-pre-line text-[15px] leading-relaxed text-body">{s.body}</p>
                  </details>
                </li>
              ))}
            </ol>
            <p className="mt-4 text-xs text-muted">Tap a section to read it in full.</p>
          </Card>

          {c.status === "sent" && <ClientSign id={id} organisation={org} />}
          {c.status === "signed" && (
            <Card>
              <p className="rounded-xl bg-green-tint px-4 py-3 text-sm font-medium text-green">
                Signed on {day(c.completed_at!)}. Production starts once your deposit is paid.
              </p>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                {invoice && invoice.status !== "paid" && (
                  <Link href={`/invoices/${invoice.id}`} className="inline-flex h-12 items-center justify-center rounded-xl bg-blue px-5 font-semibold text-white">
                    Pay deposit · {naira(invoice.amount_kobo)}
                  </Link>
                )}
                {c.pdf_path && (
                  <a href={`/agreements/${id}/pdf`} className="inline-flex h-12 items-center justify-center rounded-xl border border-line-2 bg-white px-5 font-semibold">
                    Download signed PDF
                  </a>
                )}
              </div>
            </Card>
          )}
        </div>
      </>
    );
  }

  // ---------------------------------------------------------------- staff
  const draft = c.status === "draft";
  return (
    <>
      <Link href={`/projects/${project.id}`} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-blue">
        ← {project.title}
      </Link>
      <PageHeader
        title={`Service agreement · ${c.title}`}
        subtitle={`${c.reference} · ${draft ? "draft, built from the clause templates" : c.status === "void" ? `cancelled: ${c.void_reason}` : `${org} · ${STAGES[project.stage]}`}`}
        actions={<span />}
      />
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card title="Terms">
          {draft ? (
            <AgreementEditor id={id} sections={sections} />
          ) : (
            <>
              <ol className="flex flex-col divide-y divide-line">
                {sections.map((s, i) => (
                  <li key={i} className="py-3 first:pt-0">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-semibold">
                        {i + 1}. {s.heading}
                      </h3>
                      {s.from_template && <span className="shrink-0 rounded-full bg-cream px-2.5 py-1 text-xs text-muted">From template</span>}
                    </div>
                    <p className="mt-1 whitespace-pre-line text-[15px] leading-relaxed text-body">{s.body}</p>
                  </li>
                ))}
              </ol>
              <p className="mt-3 border-t border-line pt-3 text-sm text-muted">
                Every clause is editable before sending. After both parties sign, the agreement is locked and stored as a PDF with a signing record.
              </p>
            </>
          )}
        </Card>

        <div className="flex flex-col gap-4">
          <Card title="Signatures">
            <ul className="flex flex-col gap-3">
              {(["oazi", "client"] as const).map((party) => {
                const s = signatures.find((g) => g.party === party);
                return (
                  <li key={party} className="flex items-center gap-3 rounded-2xl border border-line p-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-green-tint text-xs font-bold text-green">
                      {s ? initials(s.name) : "?"}
                    </span>
                    <div className="min-w-0 flex-1 leading-tight">
                      <div className="font-semibold">{s?.name ?? (party === "oazi" ? "OAZI IMAGERY" : org)}</div>
                      <div className="text-sm text-muted">{party === "oazi" ? "OAZI IMAGERY" : org}</div>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${s ? "bg-green-tint text-green" : "bg-cream text-muted"}`}>
                      {s ? `✓ Signed ${day(s.signedAt)}` : "Not signed"}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Card>

          {!draft && (
            <Card title="Signing record">
              <dl className="divide-y divide-line text-[15px]">
                <Row label="Sent" value={when(c.sent_at)} />
                <Row label="Opened by client" value={c.opened_at ? `${when(c.opened_at)}${c.opened_device ? ` · ${c.opened_device}` : ""}` : "Not yet"} />
                <Row label="Verified by" value="Email code" />
                <Row label="Status" value={c.status === "signed" ? "Fully signed" : c.status === "void" ? "Cancelled" : "Waiting for the client"} />
              </dl>
              {c.doc_sha256 && <p className="mt-3 break-all text-xs text-muted">Fingerprint {c.doc_sha256}</p>}
            </Card>
          )}

          {c.status === "signed" && (
            <p className="flex gap-2 rounded-2xl bg-green-tint px-4 py-3 text-sm text-green">
              <span aria-hidden>✓</span>
              <span>
                Gate 1 cleared. The project moved to <strong>Contracted</strong>. Next: the deposit invoice
                {invoice ? ` of ${naira(invoice.amount_kobo)} was sent automatically` : ` of ${naira(deposit)}`}.
              </span>
            </p>
          )}

          {draft && person.role === "admin" && <SignAndSend id={id} defaultName={person.full_name} />}
          {draft && person.role !== "admin" && (
            <p className="rounded-2xl bg-blue-tint px-4 py-3 text-sm text-blue-deep">An admin signs for OAZI and sends it to the client.</p>
          )}

          <div className="flex flex-wrap gap-2">
            {c.status === "signed" && c.pdf_path && (
              <a href={`/agreements/${id}/pdf`} className="inline-flex h-11 items-center gap-2 rounded-xl border border-line-2 bg-white px-4 font-semibold">
                ↓ Download PDF
              </a>
            )}
            {invoice && person.role === "admin" && (
              <Link href={`/invoices/${invoice.id}`} className="inline-flex h-11 items-center gap-2 rounded-xl bg-blue px-4 font-semibold text-white">
                <Icons.finance width={18} height={18} /> Open deposit invoice
              </Link>
            )}
          </div>
          {(draft || c.status === "sent") && person.role === "admin" && <VoidLink id={id} />}
        </div>
      </div>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-2.5">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-semibold">{value}</dd>
    </div>
  );
}

