// A small SMTP client: one connection per run, many messages. Replaces
// nodemailer, whose start-up cost alone used most of the Edge Function CPU
// budget. Supports implicit TLS (port 465, hosted) and plain connections
// (local Mailpit). Messages are UTF-8, multipart text + HTML, base64.

export type Message = { from: string; replyTo?: string; to: string; subject: string; text: string; html: string };
type Opts = { host: string; port: number; user?: string; pass?: string; heloName?: string };

const enc = new TextEncoder();
const dec = new TextDecoder();
const TIMEOUT = 15_000;

const b64 = (s: string) => {
  const bytes = enc.encode(s);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const wrap76 = (s: string) => s.replace(/.{1,76}/g, "$&\r\n");
// RFC 2047 encoded-word for non-ASCII header text (for example ₦ in subjects).
const header = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
export const address = (s: string) => (s.match(/<([^>]+)>/)?.[1] ?? s).trim();
const named = (s: string) => {
  const m = s.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return m && m[1] ? `${header(m[1])} <${m[2]}>` : `<${address(s)}>`;
};

function mime(m: Message) {
  const boundary = `sia-${crypto.randomUUID()}`;
  const domain = address(m.from).split("@")[1] ?? "localhost";
  const lines = [
    `From: ${named(m.from)}`,
    `To: <${m.to}>`,
    ...(m.replyTo ? [`Reply-To: ${named(m.replyTo)}`] : []),
    `Subject: ${header(m.subject)}`,
    `Date: ${new Date().toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: <${crypto.randomUUID()}@${domain}>`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrap76(b64(m.text)),
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrap76(b64(m.html)),
    `--${boundary}--`,
    "",
  ];
  return lines.join("\r\n");
}

export class Smtp {
  private conn!: Deno.Conn;
  private buf = "";
  constructor(private o: Opts) {}

  private async read(): Promise<{ code: number; text: string }> {
    const deadline = Date.now() + TIMEOUT;
    const chunk = new Uint8Array(4096);
    for (;;) {
      // A complete reply ends with a line "NNN text" (not "NNN-text").
      const m = this.buf.match(/(?:^|\r\n)(\d{3}) [^\r\n]*\r\n/);
      if (m) {
        const end = (m.index ?? 0) + m[0].length;
        const text = this.buf.slice(0, end);
        this.buf = this.buf.slice(end);
        return { code: Number(m[1]), text: text.trim() };
      }
      const left = deadline - Date.now();
      if (left <= 0) throw new Error("SMTP timeout");
      let timer: number | undefined;
      const n = await Promise.race([
        this.conn.read(chunk),
        new Promise<never>((_, rej) => (timer = setTimeout(() => rej(new Error("SMTP timeout")), left))),
      ]).finally(() => clearTimeout(timer));
      if (n === null) throw new Error("SMTP connection closed");
      this.buf += dec.decode(chunk.subarray(0, n));
    }
  }

  private async cmd(line: string, ok: number[]): Promise<string> {
    await this.conn.write(enc.encode(line + "\r\n"));
    const r = await this.read();
    if (!ok.includes(r.code)) {
      const shown = line.startsWith("AUTH") ? "AUTH" : line.split(" ")[0];
      // 5xx replies are final; 4xx may work later.
      throw new Error(`${r.code >= 500 ? "permanent: " : ""}SMTP ${shown} ${r.text.slice(0, 200)}`);
    }
    return r.text;
  }

  async open() {
    const { host, port } = this.o;
    this.conn = port === 465 ? await Deno.connectTls({ hostname: host, port }) : await Deno.connect({ hostname: host, port });
    const hello = await this.read();
    if (hello.code !== 220) throw new Error(`SMTP greeting ${hello.text.slice(0, 200)}`);
    await this.cmd(`EHLO ${this.o.heloName ?? "localhost"}`, [250]);
    if (this.o.user) {
      await this.cmd(`AUTH PLAIN ${b64(`\0${this.o.user}\0${this.o.pass ?? ""}`)}`, [235]);
    }
  }

  async send(m: Message): Promise<string> {
    try {
      await this.cmd(`MAIL FROM:<${address(m.from)}>`, [250]);
      await this.cmd(`RCPT TO:<${m.to}>`, [250, 251]);
      await this.cmd("DATA", [354]);
      // Dot-stuffing: a line starting with "." gets another ".".
      const body = mime(m).replace(/\r\n\./g, "\r\n..");
      return await this.cmd(`${body}\r\n.`, [250]);
    } catch (e) {
      // Leave the session ready for the next message.
      await this.cmd("RSET", [250]).catch(() => {});
      throw e;
    }
  }

  async close() {
    try {
      await this.cmd("QUIT", [221]);
    } catch { /* closing anyway */ }
    try {
      this.conn.close();
    } catch { /* already closed */ }
  }
}
