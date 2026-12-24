// Rules for join links: a link anyone can open to become a member of a group, made for the group or for one event.

/** How long after an event its join link keeps working. */
export const JOIN_LINK_GRACE_MS = 2 * 24 * 60 * 60 * 1000;

type EventTimes = { starts_at: string; ends_at: string | null };

/** An event's link stops 2 days after the event ends, or after it starts when it has no end time. */
export function joinLinkEndsAt(event: EventTimes): number {
  return Date.parse(event.ends_at ?? event.starts_at) + JOIN_LINK_GRACE_MS;
}

/** A group's link (no event) never stops by itself. */
export function joinLinkOpen(event: EventTimes | null, now: number): boolean {
  return event === null || now < joinLinkEndsAt(event);
}
