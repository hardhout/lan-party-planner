import { describe, expect, it } from "vitest";
import {
  LOGIN_FAILURE_WINDOW_MS,
  LOGIN_LOCKOUT_MS,
  lockoutMessage,
  lockoutRemainingMs,
  recordLoginFailure,
  type LoginGuardState,
} from "@/lib/login-guard";

const start = Date.UTC(2026, 0, 1, 12);

describe("password sign-in lockout", () => {
  it("starts a 15-minute lockout on the fifth failure", () => {
    let state: LoginGuardState | undefined;
    for (let failure = 0; failure < 4; failure += 1) {
      state = recordLoginFailure(state, start + failure * 1000);
    }
    expect(state).toMatchObject({ failures: 4, lockedUntil: null });

    state = recordLoginFailure(state, start + 4000);
    expect(state.failures).toBe(5);
    expect(lockoutRemainingMs(state, start + 4000)).toBe(LOGIN_LOCKOUT_MS);
    expect(lockoutMessage(lockoutRemainingMs(state, start + 4000))).toBe(
      "Too many failed sign-in attempts. Try again in 15 minutes.",
    );
    expect(lockoutRemainingMs(state, start + 4000 + 5 * 60 * 1000)).toBe(10 * 60 * 1000);
    expect(lockoutRemainingMs(state, start + 4000 + LOGIN_LOCKOUT_MS)).toBe(0);
  });

  it("does not count failures outside the 10-minute window", () => {
    let state: LoginGuardState | undefined;
    for (let failure = 0; failure < 4; failure += 1) {
      state = recordLoginFailure(state, start);
    }
    state = recordLoginFailure(state, start + LOGIN_FAILURE_WINDOW_MS + 1);
    expect(state).toEqual({
      failures: 1,
      windowStartedAt: start + LOGIN_FAILURE_WINDOW_MS + 1,
      lockedUntil: null,
    });
  });

  it("starts a fresh window after the lockout expires", () => {
    let state: LoginGuardState | undefined;
    for (let failure = 0; failure < 5; failure += 1) {
      state = recordLoginFailure(state, start);
    }
    const afterLockout = start + LOGIN_LOCKOUT_MS;
    state = recordLoginFailure(state, afterLockout);
    expect(state).toEqual({ failures: 1, windowStartedAt: afterLockout, lockedUntil: null });
  });
});
