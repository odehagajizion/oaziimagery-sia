// Formatting in West Africa Time, in the way the SIA designs show it.
export const TZ = "Africa/Lagos";

export const STAGES = [
  "Enquiry",
  "Discovery call",
  "Proposal",
  "Contracted",
  "In production",
  "Review",
  "Delivered",
  "Aftercare",
] as const;

// Money is stored in kobo. ₦34.0m, ₦850k, ₦12,500.
export function naira(kobo: number | null | undefined) {
  const n = (kobo ?? 0) / 100;
  if (n >= 1_000_000) return `₦${(n / 1_000_000).toFixed(1)}m`;
  if (n >= 10_000) return `₦${Math.round(n / 1000)}k`;
  return `₦${n.toLocaleString("en-NG")}`;
}

export function longDate(d: Date = new Date()) {
  return d.toLocaleDateString("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

export function slotLabel(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).replace(",", " ·");
}

export function timeAgo(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

export function greeting(d: Date = new Date()) {
  const h = Number(d.toLocaleString("en-GB", { timeZone: TZ, hour: "2-digit", hour12: false }));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

// Discovery-call options: the confirmed or requested time first, then the
// next working days at 10:00, 14:00 and 16:00 Lagos time. 4 in all.
export function callSlots(requestedLocal: string | null, confirmedIso: string | null, now: Date = new Date()) {
  const out: { iso: string; label: string }[] = [];
  const add = (iso: string) => {
    const t = new Date(iso).getTime();
    if (t > now.getTime() && !out.some((s) => new Date(s.iso).getTime() === t)) out.push({ iso: new Date(iso).toISOString(), label: slotLabel(iso) });
  };
  if (confirmedIso) add(confirmedIso);
  if (requestedLocal) add(`${requestedLocal.slice(0, 16)}:00+01:00`);
  const hours = ["10:00", "14:00", "16:00"];
  const day = new Date(now);
  let h = 0;
  while (out.length < 4 && h < 30) {
    day.setUTCDate(day.getUTCDate() + 1);
    const ymd = day.toLocaleDateString("en-CA", { timeZone: TZ });
    const dow = new Date(`${ymd}T12:00:00+01:00`).getUTCDay();
    if (dow === 0 || dow === 6) continue;
    add(`${ymd}T${hours[h % hours.length]}:00+01:00`);
    h++;
  }
  return out;
}

// Today's start and end in Lagos, as ISO strings, for "calls today".
export function todayRangeWAT(now: Date = new Date()) {
  const ymd = now.toLocaleDateString("en-CA", { timeZone: TZ }); // YYYY-MM-DD
  return { start: `${ymd}T00:00:00+01:00`, end: `${ymd}T23:59:59+01:00` };
}

// A moment n days ago, as an ISO string (for "since" filters in queries).
export function daysAgo(n: number) {
  return new Date(Date.now() - n * 86_400_000).toISOString();
}
