import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { all, now, one, run } from "./db.server";
import { requireMember, requireOrganizer } from "./auth.server";
import { applyProposal, deleteProposals, describeProposal, type ProposalRow } from "./contrib.server";
import { proposalBlob, removeBlob } from "./files.server";
import { notifyProposalDecided } from "./notify.server";
import { AREAS } from "./permissions";

const id = z.string().min(1).max(64);
type Row = ProposalRow & { status: "pending" | "declined"; reply: string; created_at: string; name: string };

/** Organizers see everything waiting for approval; members see what they sent themselves and how it went. */
export const listProposals = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ groupId: id, area: z.enum(AREAS) }).parse(d))
  .handler(async ({ data }) => {
    const { user, role } = requireMember(data.groupId);
    const organizer = role === "organizer";
    const rows = all<Row>(
      `SELECT p.id, p.group_id, p.user_id, p.area, p.target_id, p.payload, p.status, p.reply, p.created_at, u.name
       FROM proposals p JOIN users u ON u.id = p.user_id
       JOIN memberships m ON m.group_id = p.group_id AND m.user_id = p.user_id
       WHERE p.group_id = ? AND p.area = ? AND ((? AND p.status = 'pending') OR p.user_id = ?) ORDER BY p.created_at`,
      data.groupId, data.area, organizer ? 1 : 0, user.id,
    );
    return {
      organizer,
      items: rows.map((r) => ({
        id: r.id, ...describeProposal(r), change: !!r.target_id, status: r.status, reply: r.reply,
        createdAt: r.created_at, by: r.name, mine: r.user_id === user.id,
      })),
    };
  });

export const decideProposal = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ groupId: id, id, approve: z.boolean(), reply: z.string().trim().max(1000) }).parse(d))
  .handler(async ({ data }) => {
    requireOrganizer(data.groupId);
    const row = one<ProposalRow>(
      `SELECT p.id, p.group_id, p.user_id, p.area, p.target_id, p.payload FROM proposals p
       JOIN memberships m ON m.group_id = p.group_id AND m.user_id = p.user_id
       WHERE p.id = ? AND p.group_id = ? AND p.status = 'pending'`,
      data.id, data.groupId,
    );
    if (!row) throw new Error("This is no longer waiting for approval.");
    const { title } = describeProposal(row);
    if (data.approve) {
      await applyProposal(row);
      run("DELETE FROM proposals WHERE id = ?", row.id);
    } else {
      run("UPDATE proposals SET status = 'declined', reply = ?, decided_at = ? WHERE id = ?", data.reply, now(), row.id);
      removeBlob(proposalBlob(row));
    }
    await notifyProposalDecided(data.groupId, row.user_id, row.area, title, data.approve, data.reply);
    return { ok: true };
  });

/** A member takes back what they sent, or clears a declined one from their list. */
export const withdrawProposal = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ groupId: id, id }).parse(d))
  .handler(async ({ data }) => {
    const { user } = requireMember(data.groupId);
    deleteProposals(data.groupId, user.id, data.id);
    return { ok: true };
  });
