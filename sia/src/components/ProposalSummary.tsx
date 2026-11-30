import { naira } from "@/lib/format";
import { nairaFull, PROPOSAL_LABEL, type Proposal } from "@/lib/pipeline";

export function ProposalSummary({ p, showFee }: { p: Proposal; showFee: boolean }) {
  const deposit = p.fee_kobo != null ? Math.round((p.fee_kobo * p.deposit_percent) / 100) : null;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-muted">
          {p.reference} · version {p.version}
        </span>
        <span className="rounded-full bg-blue-tint px-2.5 py-1 text-xs font-semibold text-blue">
          {PROPOSAL_LABEL[p.status]}
          {p.status === "sent" && p.view_count > 0 ? ` · viewed ${p.view_count}×` : ""}
        </span>
      </div>
      <dl className="divide-y divide-line text-[15px]">
        <Row label="Deliverables" value={p.deliverables.length ? p.deliverables.join(", ") : "Not set"} />
        {p.shoot_days != null && <Row label="Shoot days" value={`${p.shoot_days}${p.shoot_location ? ` in ${p.shoot_location}` : ""}`} />}
        {showFee && <Row label="Fee" value={p.fee_kobo != null ? naira(p.fee_kobo) : "Not set"} />}
        {showFee && deposit != null && <Row label="Deposit" value={`${p.deposit_percent}% · ${nairaFull(deposit)}`} />}
      </dl>
      {p.status === "declined" && p.client_note && (
        <p className="rounded-xl bg-amber-tint px-3 py-2 text-sm text-amber">
          <strong>Client asked for changes:</strong> {p.client_note}
        </p>
      )}
    </div>
  );
}

export function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-2.5">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-semibold">{value}</dd>
    </div>
  );
}

