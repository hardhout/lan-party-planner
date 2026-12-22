# Roadmap — LAN Party Planner

First version (done): accounts and sign-in (password or email link), several groups per
install with invitation-only joining, events with RSVP, games library, polls, email
invitations and reminders, Docker / TrueNAS packaging.

Servers section (done): game servers with hand-set status, LAN-over-internet network with
access requests, "needs the network" on games and servers, event page notice and server list.

Server panels (done): connect CubeCoders AMP or Pterodactyl per group; its servers are listed under the
address players connect to, with live status. Built so more panels (WISP, PufferPanel…) can be added.

Sign-in protection (done): five failed password attempts within 10 minutes lock the client address for
15 minutes; successful sign-in clears its failures. Trusted forwarding headers are opt-in.

Member permissions (done): per group, organizers choose for polls, games, servers and invitations whether
members may add them, and whether an organizer approves each one first. Members change only their own.

Files (done): per group, shared files stored in the install and streamed; anyone with a file's link can download
without signing in; uploads follow the member permissions (off / approval / direct); a clear warning that it is
not for sensitive files is shown on the page, in the upload step and next to the permission setting.

Later (not started): more server panels (WISP, PufferPanel), automatic NetBird enrolment, event feedback and history,
date-availability polls linked to an event, duplicating a past event.
