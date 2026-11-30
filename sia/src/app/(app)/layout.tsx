import { Shell, type NavItem } from "@/components/Shell";
import { getPerson, initials, ROLE_LABEL, type AppRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "../sign-in/actions";

// Menus by role, from the "Screens by role" table in the SIA system design.
// Items marked soon arrive in later phases.
function navFor(role: AppRole, newEnquiries: number): NavItem[] {
  const all: Record<string, NavItem> = {
    overview: { href: "/", label: "Overview", icon: "overview" },
    enquiries: { href: "/enquiries", label: "Enquiries", icon: "enquiries", badge: newEnquiries },
    pipeline: { href: "/pipeline", label: "Pipeline", icon: "pipeline" },
    schedule: { href: "/schedule", label: "Schedule", icon: "schedule" },
    finance: { href: "/finance", label: "Finance", icon: "finance" },
    contracts: { href: "/contracts", label: "Contracts", icon: "contracts" },
    messages: { href: "/messages", label: "Messages", icon: "messages", soon: true },
    portal: { href: "/portal", label: "Client portal", icon: "portal", soon: true },
    reports: { href: "/reports", label: "Reports", icon: "reports", soon: true },
    automations: { href: "/automations", label: "Automations", icon: "automations" },
    templates: { href: "/templates", label: "Templates", icon: "templates" },
    team: { href: "/team", label: "Team", icon: "team" },
    jobs: { href: "/jobs", label: "My editing jobs", icon: "jobs" },
    editing: { href: "/jobs", label: "Editing", icon: "jobs" },
    space: { href: "/", label: "My projects", icon: "overview" },
  };
  const pick = (...keys: string[]) => keys.map((k) => all[k]!);
  switch (role) {
    case "admin":
      return pick("overview", "enquiries", "pipeline", "schedule", "editing", "finance", "contracts", "messages", "portal", "reports", "automations", "templates", "team");
    case "team_lead":
      return pick("overview", "pipeline", "schedule", "editing", "contracts", "messages", "team");
    case "member":
      return pick("overview", "pipeline", "schedule", "editing", "messages", "team");
    case "editor":
      return pick("jobs");
    case "client":
      return pick("space");
  }
}

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const person = await getPerson();
  let newEnquiries = 0;
  if (person.role === "admin") {
    const supabase = await createClient();
    const { count } = await supabase.from("enquiries").select("id", { count: "exact", head: true }).eq("status", "new");
    newEnquiries = count ?? 0;
  }
  return (
    <Shell
      nav={navFor(person.role, newEnquiries)}
      person={{ name: person.full_name, initials: initials(person.full_name), roleLabel: `${ROLE_LABEL[person.role]}${person.title ? ` · ${person.title}` : ""}` }}
      signOut={signOut}
    >
      {children}
    </Shell>
  );
}
