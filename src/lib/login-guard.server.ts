import { createHash } from "node:crypto";
import { getRequestIP } from "@tanstack/react-start/server";
import { one, run } from "./db.server";
import {
  lockoutMessage,
  lockoutRemainingMs,
  recordLoginFailure,
  type LoginGuardState,
} from "./login-guard";

type AttemptRow = {
  failures: number;
  window_started_at: string;
  locked_until: string | null;
};

const RETENTION_MS = 24 * 60 * 60 * 1000;

/** Only trust forwarding headers when the installer says a trusted proxy supplies them. */
function clientKey(email: string): string {
  const trustProxy = process.env["TRUST_PROXY"] === "true";
  const ip = getRequestIP({ xForwardedFor: trustProxy });
  // If the runtime supplies no address, limit this email instead of everyone together.
  const identity = ip ? `ip:${ip}` : `unknown:${email.trim().toLowerCase()}`;
  return createHash("sha256").update(identity).digest("hex");
}

function stateFor(key: string): LoginGuardState | undefined {
  const row = one<AttemptRow>(
    "SELECT failures, window_started_at, locked_until FROM login_attempts WHERE client_hash = ?",
    key,
  );
  if (!row) return undefined;
  return {
    failures: row.failures,
    windowStartedAt: Date.parse(row.window_started_at),
    lockedUntil: row.locked_until ? Date.parse(row.locked_until) : null,
  };
}

export function currentLoginBlock(email: string): string | null {
  const remaining = lockoutRemainingMs(stateFor(clientKey(email)), Date.now());
  return remaining > 0 ? lockoutMessage(remaining) : null;
}

/** Returns the lockout error when this failure reaches the limit. */
export function noteLoginFailure(email: string): string | null {
  const at = Date.now();
  const key = clientKey(email);
  const next = recordLoginFailure(stateFor(key), at);
  run(
    `INSERT INTO login_attempts (client_hash, failures, window_started_at, locked_until, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(client_hash) DO UPDATE SET
       failures = excluded.failures, window_started_at = excluded.window_started_at,
       locked_until = excluded.locked_until, updated_at = excluded.updated_at`,
    key,
    next.failures,
    new Date(next.windowStartedAt).toISOString(),
    next.lockedUntil === null ? null : new Date(next.lockedUntil).toISOString(),
    new Date(at).toISOString(),
  );
  // One row per client is kept; old, inactive rows do not need to remain in backups.
  run("DELETE FROM login_attempts WHERE updated_at < ?", new Date(at - RETENTION_MS).toISOString());
  return next.lockedUntil === null ? null : lockoutMessage(next.lockedUntil - at);
}

export function clearLoginFailures(email: string): void {
  run("DELETE FROM login_attempts WHERE client_hash = ?", clientKey(email));
}
