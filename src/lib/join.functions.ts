import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { now, one, run, uid } from "./db.server";
import { baseUrl, currentUser, hashPassword, personalLink, requireUser, startSession } from "./auth.server";
import { changeJoinLink, findJoinLink, findSignup, joinThrough, startSignup } from "./join.server";
import { sendMail } from "./mail.server";
import { notifyJoinedByLink } from "./notify.server";

const id = z.string().min(1).max(64);
const token = z.string().min(10).max(200);

/** What someone opening a join link sees. Reachable without sign-in: the link itself is the permission. */
export const getJoinLink = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ token }).parse(d))
  .handler(async ({ data }) => {
    const target = findJoinLink(data.token);
    if (!target) return null;
    const me = currentUser();
    const member = me ? !!one("SELECT 1 FROM memberships WHERE group_id = ? AND user_id = ?", target.groupId, me.id) : false;
    return { ...target, signedInAs: me?.email ?? null, member };
  });

/** Someone who is signed in joins the link's group. */
export const acceptJoinLink = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ token }).parse(d))
  .handler(async ({ data }) => {
    const user = requireUser();
    const target = findJoinLink(data.token);
    if (!target) throw new Error("This link no longer works.");
    if (joinThrough(target, user.id)) await notifyJoinedByLink(target.groupId, user.id, target.eventTitle);
    return { groupId: target.groupId, eventId: target.eventId };
  });

/**
 * Someone without a session asks to join. They get an email either way and nothing else happens yet: a new address
 * gets a confirmation link, an address that already has an account gets a sign-in link back to the join page. The
 * answer is the same for both, so it never reveals who has an account.
 */
export const requestJoin = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({
      token,
      name: z.string().trim().min(1).max(80),
      email: z.string().trim().toLowerCase().email().max(200),
      password: z.string().min(8, "Use at least 8 characters.").max(200),
    }).parse(d),
  )
  .handler(async ({ data }): Promise<{ emailed: boolean }> => {
    const target = findJoinLink(data.token);
    if (!target) throw new Error("This link no longer works.");
    const existing = one<{ id: string; name: string }>("SELECT id, name FROM users WHERE email = ?", data.email);
    const status = existing
      ? await sendMail(
          data.email,
          `Join ${target.groupName} on LAN Party Planner`,
          `Hi ${existing.name},\n\nYou already have an account with this email address. Sign in with this link, then choose Join the group:\n${personalLink(existing.id, `/join/${data.token}`, 1)}\n\nIf you didn't ask for this, you can ignore this email.`,
        )
      : await sendMail(
          data.email,
          `Confirm your email address to join ${target.groupName}`,
          `Hi ${data.name},\n\nConfirm your email address to join ${target.groupName} on LAN Party Planner. The link works once and for 24 hours:\n${baseUrl()}/confirm/${startSignup({ joinToken: data.token, email: data.email, name: data.name, passwordHash: hashPassword(data.password) })}\n\nIf you didn't ask for this, you can ignore this email: no account is made.`,
        );
    return { emailed: status === "sent" };
  });

/** What the confirmation page shows; looking does not use the link up. */
export const getSignup = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ token }).parse(d))
  .handler(async ({ data }) => {
    const signup = findSignup(data.token);
    const target = signup ? findJoinLink(signup.joinToken) : null;
    return signup && target ? { email: signup.email, groupName: target.groupName } : null;
  });

/** The confirmation link from the email: only now the account is made and joins the group. */
export const confirmJoin = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ token }).parse(d))
  .handler(async ({ data }) => {
    const signup = findSignup(data.token, true);
    const target = signup ? findJoinLink(signup.joinToken) : null;
    if (!signup || !target) throw new Error("This link no longer works. Open the join link again to get a new email.");
    if (one("SELECT 1 FROM users WHERE email = ?", signup.email)) throw new Error("This email address already has an account. Sign in instead.");
    const userId = uid();
    run(
      "INSERT INTO users (id, email, name, password_hash, is_admin, created_at) VALUES (?, ?, ?, ?, 0, ?)",
      userId, signup.email, signup.name, signup.passwordHash, now(),
    );
    startSession(userId);
    if (joinThrough(target, userId)) await notifyJoinedByLink(target.groupId, userId, target.eventTitle);
    return { groupId: target.groupId, eventId: target.eventId };
  });

/** Only an organizer of the group or the installation admin creates, replaces or turns off a join link. */
export const setJoinLink = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ groupId: id, eventId: id.optional(), action: z.enum(["create", "replace", "off"]) }).parse(d))
  .handler(async ({ data }) => {
    const user = requireUser();
    const organizer = one("SELECT 1 FROM memberships WHERE group_id = ? AND user_id = ? AND role = 'organizer'", data.groupId, user.id);
    if (!organizer && !user.is_admin) throw new Error("Only a group organizer or the installation admin can do this.");
    const t = changeJoinLink(data.groupId, data.eventId ?? null, data.action, user.id);
    return { action: data.action, link: t ? `${baseUrl()}/join/${t}` : null };
  });
