import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSetting, setSetting } from "./db.server";
import { baseUrl, requireAdmin } from "./auth.server";
import { recentOutbox, sendMail, smtpConfig, type SmtpConfig } from "./mail.server";

export const getAdmin = createServerFn({ method: "GET" }).handler(async () => {
  requireAdmin();
  const c = smtpConfig();
  return {
    smtp: c ? { host: c.host, port: c.port, secure: c.secure, user: c.user, from: c.from, hasPassword: !!c.pass } : null,
    savedBaseUrl: getSetting("base_url") ?? "",
    effectiveBaseUrl: baseUrl(),
    outbox: recentOutbox(),
  };
});

export const saveSettings = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({
      baseUrl: z.string().trim().max(200).refine((v) => v === "" || /^https?:\/\//.test(v), "Start with http:// or https://"),
      host: z.string().trim().max(200), port: z.number().int().min(1).max(65535), secure: z.boolean(),
      user: z.string().trim().max(200), pass: z.string().max(500), from: z.string().trim().max(200),
    }).parse(d),
  )
  .handler(async ({ data }) => {
    requireAdmin();
    setSetting("base_url", data.baseUrl);
    // An empty password field keeps the password that is already saved.
    const pass = data.pass || smtpConfig()?.pass || "";
    const cfg: SmtpConfig = { host: data.host, port: data.port, secure: data.secure, user: data.user, pass, from: data.from };
    setSetting("smtp", JSON.stringify(cfg));
    return { ok: true };
  });

export const sendTestEmail = createServerFn({ method: "POST" }).handler(async () => {
  const admin = requireAdmin();
  const status = await sendMail(
    admin.email,
    "LAN Party Planner test email",
    `Hi ${admin.name},\n\nEmail sending works. Invitations and reminders will be delivered from now on.`,
  );
  return { status };
});
