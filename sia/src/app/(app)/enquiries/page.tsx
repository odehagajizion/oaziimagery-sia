import type { Metadata } from "next";
import Link from "next/link";
import { requireRole, initials } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { callSlots, slotLabel, timeAgo } from "@/lib/format";
import { Empty, PageHeader, StatusPill } from "@/components/ui";
import { EnquiryActions } from "./EnquiryActions";

export const metadata: Metadata = { title: "Enquiries" };

export type Enquiry = {
  id: string;
  status: "new" | "call_booked" | "converted" | "closed";
  contact_name: string;
  organisation_name: string | null;
  email: string;
  phone: string | null;
  sector: string | null;
  services: string[];
  budget_range: string | null;
  message: string;
  requested_call_at: string | null;
  requested_call_label: string | null;
  confirmed_call_at: string | null;
  whatsapp_opt_in: boolean;
  owner_id: string | null;
  lead_id: string | null;
  closed_reason: string | null;
  created_at: string;
};

export default async function EnquiriesPage({ searchParams }: PageProps<"/enquiries">) {
  await requireRole("admin");
  const params = await searchParams;
  const supabase = await createClient();

  const [{ data: list }, { data: staff }] = await Promise.all([
    supabase.from("enquiries").select("*").order("created_at", { ascending: false }).limit(50),
    supabase.from("people").select("id, full_name, role").in("role", ["admin", "team_lead", "member"]).eq("active", true).order("full_name"),
  ]);
  const enquiries = (list ?? []) as Enquiry[];
  const order = { new: 0, call_booked: 1, converted: 2, closed: 3 } as const;
  enquiries.sort((a, b) => order[a.status] - order[b.status]);

  const wanted = typeof params.id === "string" ? params.id : undefined;
  const selected = enquiries.find((e) => e.id === wanted) ?? (wanted ? undefined : enquiries[0]);

  return (
    <>
      <PageHeader title="Enquiries" subtitle="Every booking from oaziimagery.org lands here first" />
      <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
        <section
          aria-label="Inbox"
          className={`self-start rounded-2xl border border-line bg-white p-3 ${selected && wanted ? "hidden lg:block" : ""}`}
        >
          <h2 className="px-3 pb-2 pt-1 text-lg font-semibold">Inbox</h2>
          {enquiries.length ? (
            <ul className="flex flex-col gap-1">
              {enquiries.map((e) => {
                const on = e.id === selected?.id;
                return (
                  <li key={e.id}>
                    <Link
                      href={`/enquiries?id=${e.id}`}
                      aria-current={on ? "true" : undefined}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 ${on ? "border-blue" : "border-transparent hover:bg-paper"}`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{e.organisation_name ?? e.contact_name}</span>
                        <span className="block truncate text-sm text-muted">
                          {e.contact_name} · {e.services[0] ?? "Enquiry"}
                        </span>
                      </span>
                      <StatusPill status={e.status} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty>No enquiries yet. Bookings from the website contact form will appear here.</Empty>
          )}
        </section>

        {selected ? (
          <EnquiryDetail enquiry={selected} staff={staff ?? []} />
        ) : (
          <section className="rounded-2xl border border-line bg-white p-6">
            <Empty>{wanted ? "That enquiry wasn't found." : "Select an enquiry to see it."}</Empty>
          </section>
        )}
      </div>
    </>
  );
}

function EnquiryDetail({ enquiry: e, staff }: { enquiry: Enquiry; staff: { id: string; full_name: string; role: string }[] }) {
  const org = e.organisation_name ?? e.contact_name;
  return (
    <section aria-label={`Enquiry from ${org}`} className="rounded-2xl border border-line bg-white p-5 sm:p-6">
      <Link href="/enquiries" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-blue lg:hidden">
        ← Inbox
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-tint font-bold text-blue">{initials(org)}</span>
          <div className="min-w-0">
            <h2 className="text-xl font-bold sm:text-2xl">{org}</h2>
            <p className="break-words text-sm text-muted">
              {e.contact_name} · <a className="underline" href={`mailto:${e.email}`}>{e.email}</a>
              {e.phone && <> · {e.phone}</>}
            </p>
          </div>
        </div>
        <span className="rounded-full bg-blue-tint px-3 py-1 text-xs font-semibold text-blue">
          {e.status === "new" ? "New" : e.status === "call_booked" ? "Call booked" : e.status === "closed" ? "Closed" : "Converted"} · {timeAgo(e.created_at)}
        </span>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <Fact label="Service" value={e.services.join(", ") || "Not given"} />
        <Fact label="Sector" value={e.sector ?? "Not given"} />
        <Fact label="Budget range" value={e.budget_range ?? "Not given"} />
      </div>

      <div className="mt-3 rounded-2xl border border-line bg-paper p-4">
        <div className="text-xs text-muted">Their story, in their words</div>
        <p className="mt-1 whitespace-pre-line leading-relaxed">{e.message}</p>
      </div>

      {e.status === "closed" ? (
        <p className="mt-5 rounded-xl bg-cream p-4 text-sm text-muted">Closed{e.closed_reason ? `: ${e.closed_reason}` : "."}</p>
      ) : (
        <EnquiryActions
          enquiry={{
            id: e.id,
            status: e.status,
            contactName: e.contact_name,
            email: e.email,
            phone: e.phone,
            whatsapp: e.whatsapp_opt_in,
            confirmedLabel: e.confirmed_call_at ? slotLabel(e.confirmed_call_at) : null,
            ownerId: e.owner_id,
            leadId: e.lead_id,
          }}
          slots={callSlots(e.requested_call_at, e.confirmed_call_at)}
          staff={staff.map((s) => ({ id: s.id, name: s.full_name, role: s.role }))}
        />
      )}
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-line bg-paper p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 font-semibold leading-snug">{value}</div>
    </div>
  );
}
