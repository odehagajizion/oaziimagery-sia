import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/session";
import { naira, STAGES } from "@/lib/format";
import { cardBadge, nextStep, type BoardProject } from "@/lib/pipeline";
import { loadBoard } from "@/lib/board";
import { Icons } from "@/components/icons";
import { Empty, PageHeader } from "@/components/ui";
import { MovePanel } from "./MovePanel";

export const metadata: Metadata = { title: "Pipeline" };

// Columns as in the pipeline design: Discovery call to Delivered.
const COLUMNS = [1, 2, 3, 4, 5, 6];
const GATED = new Set([3, 4]);

const TONE = {
  blue: "bg-blue-tint text-blue",
  green: "bg-green-tint text-green",
  amber: "bg-amber-tint text-amber",
  grey: "bg-line text-muted",
} as const;

function initialsOf(name: string | null) {
  return (name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

function Card({ p, selected, href }: { p: BoardProject; selected: boolean; href: string }) {
  const badge = cardBadge(p);
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={selected ? "true" : undefined}
      className={`block rounded-2xl border bg-white p-4 ${selected ? "border-2 border-blue" : "border-line hover:border-line-2"}`}
    >
      <div className="font-semibold leading-snug">{p.title}</div>
      <div className="mt-1 text-sm text-muted">
        {p.org}
        {p.leadName && <span className="lg:hidden"> · {p.leadName}</span>}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">{p.fee != null ? naira(p.fee) : ""}</span>
        {badge ? (
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${TONE[badge.tone]}`}>{badge.label}</span>
        ) : p.leadName ? (
          <span title={p.leadName} className="hidden h-6 w-6 items-center justify-center rounded-full bg-cream text-[10px] font-bold lg:flex">
            {initialsOf(p.leadName)}
          </span>
        ) : null}
      </div>
    </Link>
  );
}

export default async function PipelinePage({ searchParams }: PageProps<"/pipeline">) {
  const person = await requireRole("admin", "team_lead", "member");
  const params = await searchParams;
  const all = await loadBoard();
  const open = all.filter((p) => p.stage >= 1 && p.stage <= 6);
  const inPlay = open.filter((p) => p.stage <= 5).reduce((s, p) => s + (p.fee ?? 0), 0);
  const canSeeMoney = all.some((p) => p.fee != null);

  const selectedId = typeof params.p === "string" ? params.p : undefined;
  const selected = open.find((p) => p.id === selectedId);
  const mobileStage = Number(params.stage) || selected?.stage || COLUMNS.find((s) => open.some((p) => p.stage === s)) || 1;
  const link = (p: BoardProject) => `/pipeline?p=${p.id}&stage=${p.stage}`;
  const step = selected ? nextStep(selected) : null;
  const canMove = person.role === "admin" || (person.role === "team_lead" && selected?.leadName === person.full_name);

  return (
    <>
      <PageHeader
        title="Pipeline"
        subtitle={`${open.length} open ${open.length === 1 ? "project" : "projects"}${canSeeMoney ? ` · ${naira(inPlay)} in play` : ""}`}
        actions={
          person.role !== "member" ? (
            <Link href="/proposals/new" className="inline-flex h-11 items-center gap-2 rounded-xl bg-blue px-4 font-semibold text-white">
              <Icons.contracts width={18} height={18} /> New proposal
            </Link>
          ) : (
            <span />
          )
        }
      />

      {/* Phones: one stage at a time, picked with chips. */}
      <nav aria-label="Stages" className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:hidden">
        {COLUMNS.map((s) => {
          const n = open.filter((p) => p.stage === s).length;
          const on = s === mobileStage;
          return (
            <Link
              key={s}
              href={`/pipeline?stage=${s}`}
              scroll={false}
              aria-current={on ? "true" : undefined}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${on ? "bg-blue text-white" : "border border-line bg-white"}`}
            >
              {STAGES[s]} · {n}
            </Link>
          );
        })}
      </nav>
      <div className="flex flex-col gap-3 lg:hidden">
        {open.filter((p) => p.stage === mobileStage).map((p) => (
          <Card key={p.id} p={p} selected={p.id === selected?.id} href={link(p)} />
        ))}
        {!open.some((p) => p.stage === mobileStage) && <Empty>No projects at {STAGES[mobileStage]}.</Empty>}
      </div>

      {/* Desktop: the board. */}
      <div className="hidden gap-3 lg:grid lg:grid-cols-6">
        {COLUMNS.map((s) => {
          const items = open.filter((p) => p.stage === s);
          return (
            <section key={s} aria-label={STAGES[s]} className="flex min-h-[420px] flex-col gap-3 rounded-2xl bg-[#EFE8DF] p-3">
              <h2 className="flex items-start justify-between gap-2 px-1 pt-1 text-[15px] font-semibold">
                <span>{STAGES[s]}</span>
                {GATED.has(s) && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-tint px-2 py-0.5 text-xs font-semibold text-amber">
                    <Icons.lock width={12} height={12} /> Gate
                  </span>
                )}
              </h2>
              {items.map((p) => (
                <Card key={p.id} p={p} selected={p.id === selected?.id} href={link(p)} />
              ))}
            </section>
          );
        })}
      </div>

      {selected && step ? (
        <MovePanel
          projectId={selected.id}
          title={selected.title}
          step={step}
          canMove={canMove}
          isAdmin={person.role === "admin"}
        />
      ) : (
        <p className="mt-4 text-sm text-muted">Select a project to see what it needs before it can move on.</p>
      )}
      {selected && (
        <p className="mt-3 text-sm">
          <Link href={`/projects/${selected.id}`} className="font-semibold text-blue underline">
            Open {selected.title}
          </Link>
        </p>
      )}
    </>
  );
}
