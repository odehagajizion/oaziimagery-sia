"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPerson } from "@/lib/session";
import { renderAgreementPdf } from "@/lib/agreement-pdf";

export type Result = { ok: boolean; message: string };

// The person's identity always comes from their verified session, never from
// the browser. Signing runs with the server key so that the IP address and
// device are recorded by the server, not supplied by the page.
async function signer() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Please sign in again.");
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || h.get("x-real-ip") || null;
  return { user: data.user, ip, userAgent: (h.get("user-agent") ?? "").slice(0, 300) };
}

function deviceFrom(ua: string) {
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua)) return "iPad";
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? "Android phone" : "Android tablet";
  if (/Macintosh/i.test(ua)) return "Mac";
  if (/Windows/i.test(ua)) return "Windows computer";
  return "Browser";
}

const refresh = (contractId: string, projectId?: string) => {
  revalidatePath(`/agreements/${contractId}`);
  if (projectId) revalidatePath(`/projects/${projectId}`);
  revalidatePath("/pipeline");
  revalidatePath("/finance");
  revalidatePath("/");
};

export async function generateAgreement(projectId: string): Promise<Result> {
  await getPerson();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("generate_contract", { p_project: projectId });
  if (error) return { ok: false, message: error.message };
  redirect(`/agreements/${data}`);
}

export async function saveAgreement(id: string, sections: { heading: string; body: string; from_template: boolean }[]): Promise<Result> {
  await getPerson();
  const clean = sections.map((s) => ({ heading: s.heading.trim(), body: s.body.trim(), from_template: s.from_template })).filter((s) => s.heading && s.body);
  if (!clean.length) return { ok: false, message: "Keep at least one clause." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("contracts").update({ sections: clean }).eq("id", id).select("project_id").maybeSingle();
  if (error) return { ok: false, message: error.message };
  if (!data) return { ok: false, message: "Only a draft can be edited, by an admin or the project lead." };
  refresh(id, data.project_id);
  return { ok: true, message: "Saved." };
}

export async function signAndSend(id: string, typedName: string, signaturePath: string): Promise<Result> {
  const s = await signer();
  const admin = createAdminClient();
  const { error } = await admin.rpc("sign_and_send_contract", {
    p_contract: id, p_user: s.user.id, p_typed_name: typedName, p_signature_svg: signaturePath,
    p_ip: s.ip, p_user_agent: s.userAgent, p_device: deviceFrom(s.userAgent),
  });
  if (error) return { ok: false, message: error.message };
  refresh(id);
  return { ok: true, message: "Signed and sent. The client can now review and sign it." };
}

export async function recordOpen(id: string) {
  const s = await signer();
  const supabase = await createClient();
  await supabase.rpc("record_contract_open", { p_contract: id, p_device: deviceFrom(s.userAgent) });
}

export async function clientSign(id: string, typedName: string, signaturePath: string, consent: boolean): Promise<Result> {
  const s = await signer();
  const admin = createAdminClient();
  const { error } = await admin.rpc("client_sign_contract", {
    p_contract: id, p_user: s.user.id, p_typed_name: typedName, p_signature_svg: signaturePath, p_consent: consent,
    p_ip: s.ip, p_user_agent: s.userAgent, p_device: deviceFrom(s.userAgent),
  });
  if (error) return { ok: false, message: error.message };

  // Render and store the signed PDF. If this fails the signature still
  // stands; the PDF can be created again from the agreement page.
  const pdf = await storeSignedPdf(id);
  const { data } = await admin.from("contracts").select("project_id").eq("id", id).single();
  refresh(id, data?.project_id);
  return {
    ok: true,
    message: pdf.ok
      ? "Signed. Thank you. Your deposit invoice is ready below."
      : "Signed. Thank you. Your deposit invoice is ready below. (The PDF copy will follow shortly.)",
  };
}

// Server only: builds the PDF from the stored, signed record.
async function storeSignedPdf(id: string): Promise<Result> {
  const admin = createAdminClient();
  const { data: c } = await admin
    .from("contracts")
    .select("id, reference, title, sections, doc_sha256, sent_at, completed_at, status, project_id, projects(organisation_id, organisations(name))")
    .eq("id", id)
    .single();
  if (!c || c.status !== "signed") return { ok: false, message: "Agreement is not fully signed." };
  const org = (c.projects as unknown as { organisations: { name: string } | null } | null)?.organisations?.name ?? "the client";
  const { data: sigs } = await admin
    .from("signatures")
    .select("party, typed_name, signature_svg, signed_at, ip, device, people(full_name)")
    .eq("contract_id", id)
    .order("signed_at");
  const { bytes, sha256 } = await renderAgreementPdf({
    reference: c.reference,
    title: c.title,
    client: org,
    sections: (c.sections as { heading: string; body: string }[]) ?? [],
    signatures: (sigs ?? []).map((g) => ({
      party: g.party as "oazi" | "client",
      name: (g.people as unknown as { full_name: string } | null)?.full_name ?? g.typed_name,
      organisation: org,
      typedName: g.typed_name,
      svgPath: g.signature_svg,
      signedAt: g.signed_at,
      ip: g.ip as string | null,
      device: g.device,
    })),
    sentAt: c.sent_at,
    completedAt: c.completed_at!,
    docSha256: c.doc_sha256!,
  });
  const path = `${c.project_id}/${c.reference}.pdf`;
  const up = await admin.storage.from("contracts").upload(path, bytes, { contentType: "application/pdf", upsert: true });
  if (up.error) return { ok: false, message: up.error.message };
  const { error } = await admin.rpc("set_contract_pdf", { p_contract: id, p_path: path, p_sha256: sha256 });
  if (error) return { ok: false, message: error.message };
  return { ok: true, message: "PDF stored." };
}

export async function regeneratePdf(id: string): Promise<Result> {
  await getPerson();
  // Only someone who can see the agreement may trigger this.
  const supabase = await createClient();
  const { data } = await supabase.from("contracts").select("id, project_id").eq("id", id).maybeSingle();
  if (!data) return { ok: false, message: "Agreement not found." };
  const r = await storeSignedPdf(id);
  refresh(id, data.project_id);
  return r;
}

export async function voidAgreement(id: string, reason: string): Promise<Result> {
  await getPerson();
  const supabase = await createClient();
  const { error } = await supabase.rpc("void_contract", { p_contract: id, p_reason: reason });
  if (error) return { ok: false, message: error.message };
  refresh(id);
  return { ok: true, message: "Agreement cancelled. You can prepare a new one from the project." };
}
