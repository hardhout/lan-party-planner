export const LOGIN_FAILURE_LIMIT = 5;
export const LOGIN_FAILURE_WINDOW_MS = 10 * 60 * 1000;
export const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

export type LoginGuardState = {
  failures: number;
  windowStartedAt: number;
  lockedUntil: number | null;
};

export function lockoutRemainingMs(state: LoginGuardState | undefined, at: number): number {
  return Math.max(0, (state?.lockedUntil ?? 0) - at);
}

/** Count a failure in the rolling window and start the lockout on the fifth one. */
export function recordLoginFailure(
  state: LoginGuardState | undefined,
  at: number,
): LoginGuardState {
  const inWindow = state && at - state.windowStartedAt < LOGIN_FAILURE_WINDOW_MS ? state : undefined;
  const failures = (inWindow?.failures ?? 0) + 1;
  return {
    failures,
    windowStartedAt: inWindow?.windowStartedAt ?? at,
    lockedUntil: failures >= LOGIN_FAILURE_LIMIT ? at + LOGIN_LOCKOUT_MS : null,
  };
}

export function lockoutMessage(remainingMs: number): string {
  const minutes = Math.max(1, Math.ceil(remainingMs / 60_000));
  return `Too many failed sign-in attempts. Try again in ${minutes} minutes.`;
}
