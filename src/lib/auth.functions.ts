import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { now, one, run, uid } from "./db.server";
import {
  baseUrl, consumeLoginToken, createLoginToken, currentUser, endSession, hashPassword,
  requireUser, startSession, verifyPassword,
} from "./auth.server";
import { sendMail } from "./mail.server";
import { ensureScheduler } from "./notify.server";
import { inviteStep } from "./rules";
import { clearLoginFailures, currentLoginBlock, noteLoginFailure } from "./login-guard.server";

const email = z.string().trim().toLowerCase().email().max(200);
const password = z.string().min(8, "Use at least 8 characters.").max(200);
const name = z.string().trim().min(1).max(80);

const userCount = () => one<{ n: number }>("SELECT COUNT(*) AS n FROM users")?.n ?? 0;

export const getMe = createServerFn({ method: "GET" }).handler(async () => {
  ensureScheduler();
  const u = currentUser();
  return {
    needsSetup: userCount() === 0,
    user: u ? { id: u.id, email: u.email, name: u.name, isAdmin: u.is_admin === 1 } : null,
  };
});

/** First run only: creates the installation admin. */
export const setupAdmin = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ name, email, password }).parse(d))
  .handler(async ({ data }) => {
    if (userCount() > 0) throw new Error("This installation is already set up.");
    const id = uid();
    run(
      "INSERT INTO users (id, email, name, password_hash, is_admin, created_at) VALUES (?, ?, ?, ?, 1, ?)",
      id, data.email, data.name, hashPassword(data.password), now(),
    );
    startSession(id);
    return { ok: true };
  });

export const login = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ email, password: z.string().max(200) }).parse(d))
  .handler(async ({ data }) => {
    const blocked = currentLoginBlock(data.email);
    if (blocked) return { ok: false as const, error: blocked };
    const u = one<{ id: string; password_hash: string | null }>(
      "SELECT id, password_hash FROM users WHERE email = ?", data.email,
    );
    if (!u || !verifyPassword(data.password, u.password_hash)) {
      const lockout = noteLoginFailure(data.email);
      return { ok: false as const, error: lockout ?? "Wrong email or password." };
    }
    clearLoginFailures(data.email);
    startSession(u.id);
    return { ok: true as const };
  });

/** Always answers the same way, so it never reveals who has an account. */
export const requestLoginLink = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ email }).parse(d))
  .handler(async ({ data }) => {
    const u = one<{ id: string; name: string }>("SELECT id, name FROM users WHERE email = ?", data.email);
    if (u) {
      const link = `${baseUrl()}/link?token=${createLoginToken(u.id, 30)}`;
      await sendMail(
        data.email,
        "Your sign-in link for LAN Party Planner",
        `Hi ${u.name},\n\nSign in with this link. It works once and expires in 30 minutes:\n${link}\n\nIf you didn't ask for this, you can ignore this email.`,
      );
    }
    return { ok: true };
  });

export const consumeLink = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ token: z.string().min(10).max(200) }).parse(d))
  .handler(async ({ data }) => {
    const userId = consumeLoginToken(data.token);
    if (!userId) return { ok: false };
    startSession(userId);
    return { ok: true };
  });

export const logout = createServerFn({ method: "POST" }).handler(async () => {
  endSession();
  return { ok: true };
});

type InviteRow = { id: string; group_id: string; email: string; group_name: string };
const findInvite = (token: string) =>
  one<InviteRow>(
    `SELECT i.id, i.group_id, i.email, g.name AS group_name FROM invitations i JOIN groups g ON g.id = i.group_id
     WHERE i.token = ? AND i.accepted_at IS NULL AND i.expires_at > ?`,
    token, now(),
  );

export const getInvite = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ token: z.string().min(10).max(200) }).parse(d))
  .handler(async ({ data }) => {
    const inv = findInvite(data.token);
    if (!inv) return null;
    const existing = one("SELECT 1 FROM users WHERE email = ?", inv.email);
    const me = currentUser();
    return { groupName: inv.group_name, email: inv.email, step: inviteStep(inv.email, !!existing, me?.email ?? null), signedInAs: me?.email ?? null };
  });

export const acceptInvite = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ token: z.string().min(10).max(200), name: name.optional(), password: password.optional() }).parse(d),
  )
  .handler(async ({ data }) => {
    const inv = findInvite(data.token);
    if (!inv) throw new Error("This invitation is no longer valid.");
    const existing = one<{ id: string }>("SELECT id FROM users WHERE email = ?", inv.email);
    const step = inviteStep(inv.email, !!existing, currentUser()?.email ?? null);
    // The link is known to the organizer who made it, so it must never sign anyone in to an existing account.
    if (step === "sign-in") throw new Error("Sign in to your account first, then open the invitation again.");
    if (step === "wrong-account") throw new Error("This invitation is for a different account. Sign out and sign in as the invited person.");
    let userId = existing?.id;
    if (!userId) {
      if (!data.name || !data.password) throw new Error("Please enter your name and a password.");
      userId = uid();
      run(
        "INSERT INTO users (id, email, name, password_hash, is_admin, created_at) VALUES (?, ?, ?, ?, 0, ?)",
        userId, inv.email, data.name, hashPassword(data.password), now(),
      );
      startSession(userId);
    }
    run(
      "INSERT OR IGNORE INTO memberships (group_id, user_id, role, joined_at) VALUES (?, ?, 'member', ?)",
      inv.group_id, userId, now(),
    );
    run("UPDATE invitations SET accepted_at = ? WHERE id = ?", now(), inv.id);
    return { groupId: inv.group_id };
  });

export const updateAccount = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ name, newPassword: password.optional(), currentPassword: z.string().max(200).optional() }).parse(d),
  )
  .handler(async ({ data }) => {
    const user = requireUser();
    run("UPDATE users SET name = ? WHERE id = ?", data.name, user.id);
    if (data.newPassword) {
      const row = one<{ password_hash: string | null }>("SELECT password_hash FROM users WHERE id = ?", user.id);
      if (row?.password_hash && !verifyPassword(data.currentPassword ?? "", row.password_hash)) {
        throw new Error("Your current password is not correct.");
      }
      run("UPDATE users SET password_hash = ? WHERE id = ?", hashPassword(data.newPassword), user.id);
    }
    return { ok: true };
  });
