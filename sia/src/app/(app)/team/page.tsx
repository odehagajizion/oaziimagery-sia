import type { Metadata } from "next";
import { requireRole, initials, ROLE_LABEL, type AppRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { Card, Empty, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage() {
  const me = await requireRole("admin", "team_lead", "member");
  const supabase = await createClient();
  // RLS shows staff to staff; admins also see editors and client contacts.
  const { data } = await supabase
    .from("people")
    .select("id, full_name, email, role, title, user_id, active")
    .in("role", me.role === "admin" ? ["admin", "team_lead", "member", "editor"] : ["admin", "team_lead", "member"])
    .order("role")
    .order("full_name");
  const people = data ?? [];

  return (
    <>
      <PageHeader title="Team" subtitle="Everyone who works on OAZI projects" />
      <Card>
        {people.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {people.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-4 py-3 first:pt-0 last:pb-0">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-cream text-sm font-bold">{initials(p.full_name)}</span>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{p.full_name}</div>
                  <div className="truncate text-sm text-muted">
                    {p.title ?? ROLE_LABEL[p.role as AppRole]} · {p.email}
                  </div>
                </div>
                <span className="rounded-full bg-blue-tint px-3 py-1 text-xs font-semibold text-blue">{ROLE_LABEL[p.role as AppRole]}</span>
                {me.role === "admin" && (
                  <span className={`text-xs ${p.user_id ? "text-green" : "text-muted"}`}>{p.user_id ? "Can sign in" : "Not invited yet"}</span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No team members yet.</Empty>
        )}
      </Card>
    </>
  );
}
