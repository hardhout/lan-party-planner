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

export type KnownPerson = { id: string; name: string; groups: string };

/**
 * People someone already shares another group with and who are not in this group yet. They are
 * the only accounts that can be added to a group without an invitation: the adder can already see them.
 */
export function knownPeople(userId: string, groupId: string): KnownPerson[] {
  return all<KnownPerson>(
    `SELECT u.id, u.name,
       (SELECT group_concat(name, ', ') FROM (SELECT g.name FROM memberships theirs
          JOIN memberships mine ON mine.group_id = theirs.group_id AND mine.user_id = ?
          JOIN groups g ON g.id = theirs.group_id
          WHERE theirs.user_id = u.id AND theirs.group_id <> ? ORDER BY g.name COLLATE NOCASE)) AS groups
     FROM users u
     WHERE u.id <> ?
       AND EXISTS (SELECT 1 FROM memberships theirs JOIN memberships mine ON mine.group_id = theirs.group_id AND mine.user_id = ?
                   WHERE theirs.user_id = u.id AND theirs.group_id <> ?)
       AND NOT EXISTS (SELECT 1 FROM memberships x WHERE x.group_id = ? AND x.user_id = u.id)
     ORDER BY u.name COLLATE NOCASE`,
    userId, groupId, userId, userId, groupId, groupId,
  );
}

/** Makes a known person a member of the group at once; an open invitation for them is no longer needed. */
export function addKnownPerson(groupId: string, adderId: string, personId: string): KnownPerson {
  const person = knownPeople(adderId, groupId).find((p) => p.id === personId);
  if (!person) throw new Error("You can only add people from your other groups who are not in this group yet.");
  run("INSERT OR IGNORE INTO memberships (group_id, user_id, role, joined_at) VALUES (?, ?, 'member', ?)", groupId, personId, now());
  run(
    "DELETE FROM invitations WHERE group_id = ? AND accepted_at IS NULL AND email = (SELECT email FROM users WHERE id = ?)",
    groupId, personId,
  );
  return person;
}
