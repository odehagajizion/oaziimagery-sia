import Link from "next/link";
import type { ReactNode } from "react";
import { Icons } from "@/components/icons";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight sm:text-[32px]">{title}</h1>
        {subtitle && <p className="mt-1 text-muted">{subtitle}</p>}
      </div>
      {actions ?? (
        <div className="hidden items-center gap-3 sm:flex">
          <label className="flex h-11 w-64 items-center gap-2 rounded-xl border border-line bg-white px-3 text-muted">
            <Icons.search width={18} height={18} />
            <input disabled placeholder="Search clients, projects" aria-label="Search (coming soon)" className="w-full bg-transparent text-[15px] outline-none" />
          </label>
          <span aria-hidden className="flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-white text-ink">
            <Icons.bell width={18} height={18} />
          </span>
        </div>
      )}
    </header>
  );
}

export function Card({ title, children, className = "" }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-line bg-white p-5 sm:p-6 ${className}`}>
      {title && <h2 className="mb-4 text-lg font-semibold">{title}</h2>}
      {children}
    </section>
  );
}

export function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-5">
      <div className="text-sm text-muted">{label}</div>
      <div className="mt-2 text-3xl font-bold tracking-tight">{value}</div>
      <div className="mt-1 text-xs text-muted">{note}</div>
    </div>
  );
}

const PILL: Record<string, string> = {
  new: "bg-blue-tint text-blue",
  call_booked: "bg-green-tint text-green",
  converted: "bg-blue-tint text-blue-deep",
  closed: "bg-line text-muted",
};
const PILL_LABEL: Record<string, string> = { new: "New", call_booked: "Call booked", converted: "Converted", closed: "Closed" };

export function StatusPill({ status }: { status: string }) {
  return <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${PILL[status] ?? PILL.closed}`}>{PILL_LABEL[status] ?? status}</span>;
}

export function ButtonLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex h-10 items-center rounded-xl border border-line-2 bg-white px-4 text-sm font-semibold hover:border-ink">
      {children}
    </Link>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl bg-paper p-4 text-sm text-muted">{children}</p>;
}
