// What the installation admin can do across all groups, whoever started them.
import { all, now, one, run } from "./db.server";

export type GroupOverview = {
  id: string; name: string; created_at: string; creator: string | null; members: number; role: "organizer" | "member" | null;
};

/** Every group on this installation, with the asking admin's own role in it (null: not a member). */
export function allGroups(adminId: string): GroupOverview[] {
  return all<GroupOverview>(
    `SELECT g.id, g.name, g.created_at, u.name AS creator,
       (SELECT COUNT(*) FROM memberships x WHERE x.group_id = g.id) AS members,
       (SELECT role FROM memberships x WHERE x.group_id = g.id AND x.user_id = ?) AS role
     FROM groups g LEFT JOIN users u ON u.id = g.created_by ORDER BY g.name COLLATE NOCASE`,
    adminId,
  );
}

/** Makes someone an organizer of a group, whether or not they were a member. They show in its member list. */
export function joinAsOrganizer(groupId: string, userId: string): void {
  if (!one("SELECT 1 FROM groups WHERE id = ?", groupId)) throw new Error("Group not found.");
  run(
    `INSERT INTO memberships (group_id, user_id, role, joined_at) VALUES (?, ?, 'organizer', ?)
     ON CONFLICT(group_id, user_id) DO UPDATE SET role = 'organizer'`,
    groupId, userId, now(),
  );
}
