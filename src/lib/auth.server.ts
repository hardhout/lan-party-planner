import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { deleteCookie, getCookie, getRequest, setCookie } from "@tanstack/react-start/server";
import { getSetting, now, one, run, setSetting } from "./db.server";

const COOKIE = "lpp_session";
const SESSION_DAYS = 30;

export type User = { id: string; email: string; name: string; is_admin: number };
export type Role = "organizer" | "member";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");
const inFuture = (ms: number) => new Date(Date.now() + ms).toISOString();

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}
export function verifyPassword(password: string, stored: string | null): boolean {
  if (!stored) return false;
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const a = scryptSync(password, salt, 64);
  const b = Buffer.from(hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

function requestOrigin(): { origin: string; https: boolean } {
  const req = getRequest();
  const url = new URL(req.url);
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? url.host;
  const browserOrigin = req.headers.get("origin");
  const https =
    proto === "https" || url.protocol === "https:" || (browserOrigin?.startsWith("https://") ?? false);
  return { origin: browserOrigin ?? `${https ? "https" : "http"}://${host}`, https };
}

export function startSession(userId: string): void {
  const token = newToken();
  run(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
    sha(token),
    userId,
    inFuture(SESSION_DAYS * 864e5),
  );
  const { origin, https } = requestOrigin();
  setSetting("last_origin", origin);
  // Over https (including embedded previews) the cookie must be SameSite=None; plain-http
  // LAN installs cannot use Secure cookies, so they fall back to Lax.
  setCookie(COOKIE, token, {
    httpOnly: true,
    path: "/",
    maxAge: SESSION_DAYS * 86400,
    secure: https,
    sameSite: https ? "none" : "lax",
  });
}

export function endSession(): void {
  const token = getCookie(COOKIE);
  if (token) run("DELETE FROM sessions WHERE token_hash = ?", sha(token));
  deleteCookie(COOKIE, { path: "/" });
}

export function currentUser(): User | null {
  const token = getCookie(COOKIE);
  if (!token) return null;
  const user = one<User>(
    `SELECT u.id, u.email, u.name, u.is_admin FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
    sha(token),
    now(),
  );
  return user ?? null;
}

export function requireUser(): User {
  const user = currentUser();
  if (!user) throw new Error("Please sign in first.");
  return user;
}
export function requireAdmin(): User {
  const user = requireUser();
  if (!user.is_admin) throw new Error("Only the installation admin can do this.");
  return user;
}
export function requireMember(groupId: string): { user: User; role: Role } {
  const user = requireUser();
  const m = one<{ role: Role }>(
    "SELECT role FROM memberships WHERE group_id = ? AND user_id = ?",
    groupId,
    user.id,
  );
  if (!m) throw new Error("You are not a member of this group.");
  return { user, role: m.role };
}
export function requireOrganizer(groupId: string): User {
  const { user, role } = requireMember(groupId);
  if (role !== "organizer") throw new Error("Only a group organizer can do this.");
  return user;
}

/** One-time sign-in token; only its hash is stored. */
export function createLoginToken(userId: string, minutes: number): string {
  const token = newToken();
  run(
    "INSERT INTO login_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
    sha(token),
    userId,
    inFuture(minutes * 60_000),
  );
  return token;
}
export function consumeLoginToken(token: string): string | null {
  const row = one<{ user_id: string }>(
    "SELECT user_id FROM login_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?",
    sha(token),
    now(),
  );
  if (!row) return null;
  run("UPDATE login_tokens SET used_at = ? WHERE token_hash = ?", now(), sha(token));
  return row.user_id;
}

export function baseUrl(): string {
  const url =
    process.env["APP_URL"] || getSetting("base_url") || getSetting("last_origin") || "http://localhost:3000";
  return url.replace(/\/+$/, "");
}
/** Link that signs the recipient in and takes them straight to `path`. */
export function personalLink(userId: string, path: string, days = 7): string {
  const token = createLoginToken(userId, days * 1440);
  return `${baseUrl()}/link?token=${token}&next=${encodeURIComponent(path)}`;
}
