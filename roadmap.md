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

File library (done): files are stored once for the whole installation; groups add existing files from the library
instead of uploading again; a file is deleted when its last group removes it or the admin deletes it.

Admin groups overview (done): Installation settings lists every group; the admin joins any as a visible organizer.

Shared games library (done): custom games (not from Steam) are stored once for the whole installation and groups add
them from the library; only whoever added one and the server admin can edit it; the admin marks existing games as custom
in Installation settings. Games from Steam stay per group.

Admin module (done): separate overview, settings, groups, games, files and email history screens;
keep existing actions and installation-admin-only access.

Games and files flow (done): one Add a game dialog (existing custom games, Steam, or new custom game); files
attached to custom games, shown on the game and labelled on Files; file tick boxes when reusing a custom game; one
Add a file dialog; maximum players and buy/download link required; several genres per game; event warning when
Going + Maybe exceeds a game's maximum players.

Known people (done): on Members, tick people from your other groups; they become members straight away and are told by email.

Join links (done): one permanent link per group and per event, managed by organizers and the admin only; a new person
confirms their email address before becoming a member; organizers and the admin are emailed on every join; an event's
link stops 2 days after the event ends (or starts, without an end time).
