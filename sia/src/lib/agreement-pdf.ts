import "server-only";
import { createHash } from "node:crypto";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

// Renders the fully signed agreement: the terms exactly as signed, both
// signatures (drawn and typed), and the signing record with the document
// fingerprint. Stored privately; its own SHA-256 is kept in the database.

export type PdfSection = { heading: string; body: string };
export type PdfSignature = {
  party: "oazi" | "client";
  name: string;
  organisation: string;
  typedName: string;
  svgPath: string | null;
  signedAt: string;
  ip: string | null;
  device: string | null;
};

const BLUE = rgb(0.086, 0.259, 0.608); // #16429B
const INK = rgb(0.169, 0.176, 0.184); // #2B2D2F
const MUTED = rgb(0.42, 0.384, 0.353); // #6B625A

// The standard PDF fonts can't draw ₦, so money is written as NGN.
const clean = (s: string) => s.replace(/₦/g, "NGN ").replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/·/g, "-").replace(/[^\x20-\x7E\n]/g, "");

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const lines: string[] = [];
  for (const para of clean(text).split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) > width && line) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

export async function renderAgreementPdf(input: {
  reference: string;
  title: string;
  client: string;
  sections: PdfSection[];
  signatures: PdfSignature[];
  sentAt: string | null;
  completedAt: string;
  docSha256: string;
}) {
  const doc = await PDFDocument.create();
  doc.setTitle(`${input.reference} · Service agreement`);
  doc.setAuthor("OAZI IMAGERY");
  doc.setSubject(input.title);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const W = 595.28, H = 841.89, M = 56, CW = W - M * 2;
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;
  const need = (h: number) => {
    if (y - h < M + 30) {
      page = doc.addPage([W, H]);
      y = H - M;
    }
  };
  const text = (s: string, opts: { font?: PDFFont; size?: number; color?: ReturnType<typeof rgb>; gap?: number } = {}) => {
    const font = opts.font ?? regular, size = opts.size ?? 10.5;
    for (const line of wrap(s, font, size, CW)) {
      need(size + 4);
      page.drawText(line, { x: M, y: y - size, size, font, color: opts.color ?? INK });
      y -= size + 4;
    }
    y -= opts.gap ?? 0;
  };

  text("OAZI IMAGERY", { font: bold, size: 9, color: BLUE, gap: 6 });
  text("Service agreement", { font: bold, size: 22, gap: 2 });
  text(`${input.reference} - ${input.title}`, { size: 11, color: MUTED, gap: 14 });
  text(`Between OAZI IMAGERY (RC-7806774, Abuja, Nigeria) and ${input.client}.`, { gap: 14 });

  input.sections.forEach((s, i) => {
    need(40);
    text(`${i + 1}. ${s.heading}`, { font: bold, size: 12, gap: 2 });
    text(s.body, { gap: 12 });
  });

  need(60);
  y -= 6;
  text("Signatures", { font: bold, size: 14, gap: 8 });
  for (const sig of input.signatures) {
    need(130);
    const top = y;
    page.drawRectangle({ x: M, y: top - 110, width: CW, height: 110, borderColor: rgb(0.9, 0.87, 0.83), borderWidth: 1 });
    if (sig.svgPath) {
      // Signature pads draw in a 600 x 200 box; scale it into the frame.
      page.drawSvgPath(sig.svgPath, { x: M + 12, y: top - 8, scale: 0.36, borderColor: INK, borderWidth: 3.2 });
    }
    const info = [
      `${sig.party === "oazi" ? "For OAZI IMAGERY" : `For ${sig.organisation}`}: ${sig.name}`,
      `Typed name: ${sig.typedName}`,
      `Signed: ${new Date(sig.signedAt).toLocaleString("en-GB", { timeZone: "Africa/Lagos", dateStyle: "long", timeStyle: "short" })} WAT`,
      `Verified by email code${sig.device ? ` - ${sig.device}` : ""}${sig.ip ? ` - IP ${sig.ip}` : ""}`,
    ];
    let iy = top - 16;
    for (const line of info) {
      page.drawText(clean(line), { x: M + 250, y: iy, size: 9.5, font: line === info[0] ? bold : regular, color: INK, maxWidth: CW - 262 });
      iy -= 15;
    }
    y = top - 122;
  }

  need(80);
  text("Signing record", { font: bold, size: 12, gap: 4 });
  if (input.sentAt) text(`Sent: ${new Date(input.sentAt).toLocaleString("en-GB", { timeZone: "Africa/Lagos", dateStyle: "long", timeStyle: "short" })} WAT`, { size: 9.5 });
  text(`Fully signed: ${new Date(input.completedAt).toLocaleString("en-GB", { timeZone: "Africa/Lagos", dateStyle: "long", timeStyle: "short" })} WAT`, { size: 9.5 });
  text(`Document fingerprint (SHA-256) of the signed terms: ${input.docSha256}`, { size: 8.5, color: MUTED });
  text("Both parties signed exactly the terms with this fingerprint. Any later change produces a different fingerprint.", { size: 8.5, color: MUTED });

  const pages = doc.getPages();
  pages.forEach((p, i) =>
    p.drawText(`${input.reference} - page ${i + 1} of ${pages.length}`, { x: M, y: 28, size: 8, font: regular, color: MUTED }),
  );

  const bytes = await doc.save();
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return { bytes, sha256 };
}
