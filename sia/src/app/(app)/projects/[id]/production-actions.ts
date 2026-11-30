"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getPerson } from "@/lib/session";
import { parseNaira } from "@/lib/pipeline";

// Production workspace. Every write goes through the signed-in person's own
// session, so the database's access rules decide (lead/admin plans; anyone
// on the crew ticks tasks).
export type Result = { ok: boolean; message: string };

const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const orNull = (s: string) => (s ? s : null);

async function run(projectId: string, op: (db: Awaited<ReturnType<typeof createClient>>) => PromiseLike<{ error: { message: string } | null }>, done: string): Promise<Result> {
  await getPerson();
  const db = await createClient();
  const { error } = await op(db);
  if (error) return { ok: false, message: friendly(error.message) };
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/schedule");
  return { ok: true, message: done };
}

function friendly(m: string) {
  if (/row-level security|permission denied/i.test(m)) return "Only an admin or the project lead can change this.";
  return m;
}

// Lagos is UTC+1 all year, so a date and time typed in the form is WAT.
function wat(date: string, time: string) {
  if (!date) return null;
  return `${date}T${time || "08:00"}:00+01:00`;
}

export async function addDeliverable(projectId: string, fd: FormData) {
  const title = text(fd, "title");
  if (!title) return { ok: false, message: "Give the deliverable a name." };
  return run(projectId, (db) => db.from("deliverables").insert({
    project_id: projectId, title, format: orNull(text(fd, "format")), due_on: orNull(text(fd, "due_on")),
  }), "Deliverable added.");
}

export async function setDeliverableStatus(projectId: string, id: string, status: string) {
  return run(projectId, (db) => db.from("deliverables").update({ status }).eq("id", id), "Updated.");
}

export async function deleteDeliverable(projectId: string, id: string) {
  return run(projectId, (db) => db.from("deliverables").delete().eq("id", id), "Removed.");
}

export async function addShoot(projectId: string, fd: FormData) {
  const title = text(fd, "title") || "Shoot day";
  const starts = wat(text(fd, "date"), text(fd, "time"));
  if (!starts) return { ok: false, message: "Choose the shoot date." };
  return run(projectId, (db) => db.from("shoots").insert({
    project_id: projectId, title, starts_at: starts, location: orNull(text(fd, "location")), notes: orNull(text(fd, "notes")),
  }), "Shoot day booked. The crew and client are emailed.");
}

export async function setShootStatus(projectId: string, id: string, status: "planned" | "done" | "cancelled") {
  return run(projectId, (db) => db.from("shoots").update({ status }).eq("id", id), "Updated.");
}

export async function addTask(projectId: string, fd: FormData) {
  const title = text(fd, "title");
  if (!title) return { ok: false, message: "Write the task." };
  return run(projectId, (db) => db.from("tasks").insert({
    project_id: projectId, title, assignee_id: orNull(text(fd, "assignee_id")), due_on: orNull(text(fd, "due_on")),
    shoot_id: orNull(text(fd, "shoot_id")),
  }), "Task added.");
}

export async function setTaskDone(projectId: string, id: string, done: boolean) {
  return run(projectId, (db) => db.rpc("set_task_done", { p_task: id, p_done: done }), done ? "Done." : "Reopened.");
}

export async function deleteTask(projectId: string, id: string) {
  return run(projectId, (db) => db.from("tasks").delete().eq("id", id), "Removed.");
}

export async function addCost(projectId: string, fd: FormData) {
  const label = text(fd, "label");
  const amount = parseNaira(text(fd, "amount"));
  if (!label) return { ok: false, message: "Say what the cost was for." };
  if (amount == null || amount <= 0) return { ok: false, message: "Write the amount as a number, for example 45,000." };
  return run(projectId, (db) => db.from("costs").insert({
    project_id: projectId, label, amount_kobo: amount, category: text(fd, "category") || "other",
    spent_on: orNull(text(fd, "spent_on")) ?? undefined, shoot_id: orNull(text(fd, "shoot_id")),
  }), "Cost logged.");
}

export async function deleteCost(projectId: string, id: string) {
  return run(projectId, (db) => db.from("costs").delete().eq("id", id), "Removed.");
}

export async function addMember(projectId: string, fd: FormData) {
  const person = text(fd, "person_id");
  const role = text(fd, "role");
  if (!person) return { ok: false, message: "Choose someone to add." };
  return run(projectId, (db) => db.rpc("add_project_member", { p_project: projectId, p_person: person, p_role: role }), "Added to the team.");
}

export async function removeMember(projectId: string, personId: string) {
  return run(projectId, (db) => db.rpc("remove_project_member", { p_project: projectId, p_person: personId }), "Removed from the team.");
}
