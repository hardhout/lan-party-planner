// Pure rules shared by the server and covered by tests.

/** Reminders go only to people who have not answered yet. */
export function nonResponders<T extends { id: string }>(members: T[], respondedIds: string[]): T[] {
  const done = new Set(respondedIds);
  return members.filter((m) => !done.has(m.id));
}

export type PollMode = "single" | "multiple" | "preference";

/** Preference polls: 2 = definitely want, 1 = would join, 0 = not interested. */
export function tallyPoll(
  options: { id: string }[],
  votes: { option_id: string; value: number }[],
): Record<string, { score: number; voters: number }> {
  const out: Record<string, { score: number; voters: number }> = {};
  for (const o of options) out[o.id] = { score: 0, voters: 0 };
  for (const v of votes) {
    const row = out[v.option_id];
    if (!row) continue;
    row.score += v.value;
    if (v.value > 0) row.voters += 1;
  }
  return out;
}

/** Which votes a ballot may contain for a given poll mode. */
export function validBallot(mode: PollMode, ballot: { optionId: string; value: number }[]): boolean {
  const ids = new Set(ballot.map((b) => b.optionId));
  if (ids.size !== ballot.length) return false;
  if (mode === "single") return ballot.length <= 1 && ballot.every((b) => b.value === 1);
  if (mode === "multiple") return ballot.every((b) => b.value === 1);
  return ballot.every((b) => b.value === 0 || b.value === 1 || b.value === 2);
}

export type InviteStep = "create-account" | "join" | "sign-in" | "wrong-account";

/**
 * What the person opening an invitation link may do. The link alone never signs anyone in to an
 * account that already exists: its owner has to be signed in already, so whoever made or saw the
 * link cannot use it to become them.
 */
export function inviteStep(invitedEmail: string, hasAccount: boolean, signedInEmail: string | null): InviteStep {
  if (!hasAccount) return "create-account";
  if (signedInEmail === null) return "sign-in";
  return signedInEmail.trim().toLowerCase() === invitedEmail.trim().toLowerCase() ? "join" : "wrong-account";
}
