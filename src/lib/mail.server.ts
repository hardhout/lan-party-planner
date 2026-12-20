import { all, getSetting, now, run, uid } from "./db.server";

export type SmtpConfig = {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
};

export function smtpConfig(): SmtpConfig | null {
  const saved = getSetting("smtp");
  if (saved) {
    const c = JSON.parse(saved) as SmtpConfig;
    if (c.host && c.from) return c;
  }
  const env = process.env;
  const host = env["SMTP_HOST"];
  const from = env["SMTP_FROM"];
  if (!host || !from) return null;
  const port = Number(env["SMTP_PORT"] ?? 587);
  return {
    host,
    port,
    secure: env["SMTP_SECURE"] ? env["SMTP_SECURE"] === "true" : port === 465,
    user: env["SMTP_USER"] ?? "",
    pass: env["SMTP_PASS"] ?? "",
    from,
  };
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function toHtml(text: string): string {
  const body = esc(text)
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#3f6212;font-weight:600">$1</a>')
    .replace(/\n/g, "<br>");
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#18181b;max-width:560px;margin:0 auto;padding:24px">${body}<p style="color:#71717a;font-size:12px;margin-top:32px">Sent by LAN Party Planner</p></div>`;
}

export type SendResult = "sent" | "failed" | "not_configured";

/** Every message is recorded in the outbox, so nothing is lost while email is not set up. */
export async function sendMail(to: string, subject: string, text: string): Promise<SendResult> {
  const cfg = smtpConfig();
  let status: SendResult = "not_configured";
  let error: string | null = null;
  if (cfg) {
    try {
      const nodemailer = await import("nodemailer");
      const transport = nodemailer.createTransport({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.secure,
        ...(cfg.user ? { auth: { user: cfg.user, pass: cfg.pass } } : {}),
      });
      await transport.sendMail({ from: cfg.from, to, subject, text, html: toHtml(text) });
      status = "sent";
    } catch (e) {
      status = "failed";
      error = e instanceof Error ? e.message : String(e);
      console.error("Email failed:", error);
    }
  }
  run(
    "INSERT INTO outbox (id, to_email, subject, body, status, error, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    uid(),
    to,
    subject,
    text,
    status,
    error,
    now(),
  );
  return status;
}

export function recentOutbox() {
  return all<{ id: string; to_email: string; subject: string; status: string; error: string | null; created_at: string }>(
    "SELECT id, to_email, subject, status, error, created_at FROM outbox ORDER BY created_at DESC LIMIT 50",
  );
}
