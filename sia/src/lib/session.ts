import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type AppRole = "admin" | "team_lead" | "member" | "editor" | "client";

export type Person = {
  id: string;
  full_name: string;
  email: string;
  role: AppRole;
  title: string | null;
  organisation_id: string | null;
};

export const ROLE_LABEL: Record<AppRole, string> = {
  admin: "Admin",
  team_lead: "Team lead",
  member: "Team member",
  editor: "Partner editor",
  client: "Client",
};

// The signed-in person, once per request. Signs out anyone whose account is
// not linked to an active people row (for example, a deactivated user).
export const getPerson = cache(async (): Promise<Person> => {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/auth/signout");
  const { data } = await supabase
    .from("people")
    .select("id, full_name, email, role, title, organisation_id")
    .eq("user_id", auth.user.id)
    .eq("active", true)
    .maybeSingle();
  // A valid session with no active person (deactivated or removed): end it
  // in a route that can clear the cookie, or sign-in and the app would keep
  // sending the browser to each other.
  if (!data) redirect("/auth/signout");
  return data as Person;
});

export async function requireRole(...roles: AppRole[]) {
  const person = await getPerson();
  if (!roles.includes(person.role)) redirect("/");
  return person;
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}
