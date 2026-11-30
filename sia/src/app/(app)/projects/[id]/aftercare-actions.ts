"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getPerson } from "@/lib/session";

// Delivery, rating and impact check-ins. The database functions decide who
// may do each.
export type Result = { ok: boolean; message: string };

const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const count = (s: string) => {
  if (!s) return null;
  const n = Number(s.replace(/[,\s]/g, ""));
  return Number.isFinite(n) ? Math.round(n) : NaN;
};

function refresh(projectId: string) {
  revalidatePath(`/projects/${projectId}`);
  revalidatePath(`/projects/${projectId}/impact`);
  revalidatePath("/reports");
  revalidatePath("/pipeline");
}

export async function deliverFile(projectId: string, deliverableId: string, url: string): Promise<Result> {
  await getPerson();
  const db = await createClient();
  const { data, error } = await db.rpc("deliver", { p_deliverable: deliverableId, p_url: url.trim() });
  if (error) return { ok: false, message: error.message };
  refresh(projectId);
  return { ok: true, message: data ? "Everything is delivered. The client has been emailed." : "Delivered." };
}

export async function rateProject(projectId: string, fd: FormData): Promise<Result> {
  await getPerson();
  const db = await createClient();
  const { error } = await db.rpc("rate_project", {
    p_project: projectId,
    p_rating: Number(text(fd, "rating")),
    p_comment: text(fd, "comment") || null,
    p_testimonial_ok: fd.get("testimonial_ok") === "on",
  });
  if (error) return { ok: false, message: error.message };
  refresh(projectId);
  return { ok: true, message: "Thank you for your rating." };
}

export async function answerCheckin(projectId: string, checkinId: string, fd: FormData): Promise<Result> {
  await getPerson();
  const reached = count(text(fd, "people_reached"));
  const views = count(text(fd, "views"));
  if (Number.isNaN(reached) || Number.isNaN(views)) return { ok: false, message: "Write the numbers as digits, for example 1,200." };
  const db = await createClient();
  const { error } = await db.rpc("answer_checkin", {
    p_checkin: checkinId,
    p_reached: reached,
    p_views: views,
    p_outcome: text(fd, "outcome") || null,
    p_story: text(fd, "story") || null,
    p_link: text(fd, "link") || null,
  });
  if (error) return { ok: false, message: error.message };
  refresh(projectId);
  return { ok: true, message: "Thank you. Saved to your impact report." };
}
