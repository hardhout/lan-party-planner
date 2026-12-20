import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { all, now, one, run, uid } from "./db.server";
import { requireMember, requireOrganizer } from "./auth.server";
import { announcePoll, pollNonVoters } from "./notify.server";
import { tallyPoll, validBallot, type PollMode } from "./rules";

const id = z.string().min(1).max(64);
type PollRow = {
  id: string; group_id: string; event_id: string | null; question: string; mode: PollMode; closes_at: string | null;
};
const COLS = "id, group_id, event_id, question, mode, closes_at";

export const listPolls = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ groupId: id }).parse(d))
  .handler(async ({ data }) => {
    const { user } = requireMember(data.groupId);
    return all<PollRow & { event_title: string | null; voters: number; voted: number }>(
      `SELECT p.id, p.group_id, p.event_id, p.question, p.mode, p.closes_at, e.title AS event_title,
        (SELECT COUNT(DISTINCT user_id) FROM poll_votes v WHERE v.poll_id = p.id) AS voters,
        EXISTS(SELECT 1 FROM poll_votes v WHERE v.poll_id = p.id AND v.user_id = ?) AS voted
       FROM polls p LEFT JOIN events e ON e.id = p.event_id WHERE p.group_id = ? ORDER BY p.created_at DESC`,
      user.id, data.groupId,
    );
  });

export const createPoll = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({
      groupId: id, eventId: id.nullable(), question: z.string().trim().min(1).max(200),
      mode: z.enum(["single", "multiple", "preference"]), closesAt: z.string().datetime().nullable(),
      options: z.array(z.string().trim().min(1).max(120)).min(2).max(40), notify: z.boolean(),
    }).parse(d),
  )
  .handler(async ({ data }) => {
    const user = requireOrganizer(data.groupId);
    if (data.eventId && !one("SELECT 1 FROM events WHERE id = ? AND group_id = ?", data.eventId, data.groupId)) {
      throw new Error("Event not found.");
    }
    const pid = uid();
    run(
      "INSERT INTO polls (id, group_id, event_id, question, mode, closes_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      pid, data.groupId, data.eventId, data.question, data.mode, data.closesAt, user.id, now(),
    );
    data.options.forEach((label, i) =>
      run("INSERT INTO poll_options (id, poll_id, label, position) VALUES (?, ?, ?, ?)", uid(), pid, label, i),
    );
    if (data.notify) await announcePoll(pid, false);
    return { id: pid };
  });

function loadPoll(pollId: string): PollRow {
  const p = one<PollRow>(`SELECT ${COLS} FROM polls WHERE id = ?`, pollId);
  if (!p) throw new Error("Poll not found.");
  return p;
}
const isClosed = (p: PollRow) => !!p.closes_at && p.closes_at <= now();

export const getPoll = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ pollId: id }).parse(d))
  .handler(async ({ data }) => {
    const poll = loadPoll(data.pollId);
    const { user, role } = requireMember(poll.group_id);
    const options = all<{ id: string; label: string }>(
      "SELECT id, label FROM poll_options WHERE poll_id = ? ORDER BY position", poll.id,
    );
    const votes = all<{ option_id: string; user_id: string; value: number }>(
      "SELECT option_id, user_id, value FROM poll_votes WHERE poll_id = ?", poll.id,
    );
    const tally = tallyPoll(options, votes);
    const mine: Record<string, number> = {};
    for (const v of votes) if (v.user_id === user.id) mine[v.option_id] = v.value;
    return {
      poll, role, closed: isClosed(poll),
      options: options.map((o) => ({ ...o, score: tally[o.id]?.score ?? 0, voters: tally[o.id]?.voters ?? 0 })),
      mine, hasVoted: Object.keys(mine).length > 0,
      totalVoters: new Set(votes.map((v) => v.user_id)).size,
      waitingFor: pollNonVoters(poll.id, poll.group_id).map((p) => p.name),
    };
  });

export const castVote = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({
      pollId: id,
      ballot: z.array(z.object({ optionId: id, value: z.number().int().min(0).max(2) })).max(40),
    }).parse(d),
  )
  .handler(async ({ data }) => {
    const poll = loadPoll(data.pollId);
    const { user } = requireMember(poll.group_id);
    if (isClosed(poll)) throw new Error("Voting has closed.");
    if (!validBallot(poll.mode, data.ballot)) throw new Error("That vote is not allowed in this poll.");
    const valid = new Set(all<{ id: string }>("SELECT id FROM poll_options WHERE poll_id = ?", poll.id).map((o) => o.id));
    if (data.ballot.some((b) => !valid.has(b.optionId))) throw new Error("That vote is not allowed in this poll.");
    run("DELETE FROM poll_votes WHERE poll_id = ? AND user_id = ?", poll.id, user.id);
    for (const b of data.ballot) {
      run("INSERT INTO poll_votes (poll_id, option_id, user_id, value) VALUES (?, ?, ?, ?)", poll.id, b.optionId, user.id, b.value);
    }
    return { ok: true };
  });

export const deletePoll = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ pollId: id }).parse(d))
  .handler(async ({ data }) => {
    const poll = loadPoll(data.pollId);
    requireOrganizer(poll.group_id);
    run("DELETE FROM polls WHERE id = ?", poll.id);
    return { groupId: poll.group_id };
  });

/** Emails only the people who have not voted yet. */
export const remindPoll = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ pollId: id }).parse(d))
  .handler(async ({ data }) => {
    const poll = loadPoll(data.pollId);
    requireOrganizer(poll.group_id);
    return announcePoll(poll.id, true);
  });
