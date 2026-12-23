# LAN Party Planner

A self-hosted web app for organizing casual, fun gaming events with a mixed
group of friends, family and colleagues — purely for the enjoyment of playing
together, with no tickets, fees or money involved.

Plan LAN parties and game nights without chasing anyone through chat: pick a
date, vote on games, see who's coming, share files and server details, and let
reminders go only to the people who haven't answered yet.

Self-hosted and self-contained: one container, one data folder, no outside
accounts or database services.

## Built for

- **Casual, mixed groups:** gamers of all skill levels, from longtime LAN
  players to people who only join occasionally.
- **Get-togethers without commercial overhead:** no payments, sponsorships or
  ticketing — just people getting together to play.
- **Self-reliant hosting:** run it locally or on a home server with Docker or
  TrueNAS, with the app's data stored inside the install.

## What members can add

By default only a group's organizers add polls, games, servers, files and invitations. On the Members page an
organizer can open each of these up to members, either straight away or after approval. With approval,
what a member adds or changes stays hidden from the group until an organizer approves it; organizers get
an email and see a counter on the section's tab. Members can only change what they added themselves, and
connecting a server panel always stays with organizers.

## Files

Each group has a **Files** page for the things a LAN party needs: game installers, patches, maps and mods.
Files are stored as plain files in `files/` inside the data folder and are streamed, so large ones are fine.

**File sharing is not for private or sensitive data.** Every file has its own download link, and anyone who
has that link can download the file without signing in. Files are not encrypted. The page says so, and
everyone who uploads confirms it for each file.

**No malware either.** Uploaders also confirm that, as far as they know, the file carries no virus or other
malware. The app does not scan files, so the page tells everyone to download only what they trust and to
scan it themselves.

**One library for the whole installation.** Every file is stored once, however many groups use it. Next to
Upload, **Add from library** lists what other groups already shared, so a second group adds the same game
with one click instead of uploading it again; the upload form also warns when a file with the same name and
size is already there. Whoever may add files in a group can see the name, size and description of every
library file. Removing a file takes it off that group's page only; it is deleted, and its link ends, once the
last group has removed it. The installation admin sees the whole library under **Administration → Files** and can
delete a file for every group.

A file's description is shared by all groups that list it. It can be changed afterwards, by organizers and by the member who uploaded it (with the
same approval setting as uploads). Its name and contents cannot; remove it and upload again instead.

By default only organizers upload; on the Members page they can let members upload too, straight away or
after approval. One file can be up to 20 GB; set `MAX_UPLOAD_GB` to change that. If the app sits behind a
reverse proxy, raise the proxy's own upload limit too (for nginx: `client_max_body_size`).

## License

LAN Party Planner is licensed under the [MIT License](LICENSE). You may download,
use, modify and redistribute it, including for commercial use. Copies and
substantial portions must retain the copyright and license notice. The software
is provided without warranty. Third-party dependencies retain their own licenses.

## Features

- **Groups**: one installation serves several separate groups, each with its own members, events, games and polls.
- **Installation admin**: the first account sees every group under **Administration → Groups** and can join any of them as an organizer (and then shows in its member list). Group organizers have no access to Administration.
- **Invitation only**: organizers invite people by email; there is no open sign-up. A new person sets up their account from the invitation; someone who already has an account signs in first and then joins.
- **Events**: in person, online or both, with yes / maybe / no answers and an optional answer deadline.
- **Games library**: a permanent collection per group, with install notes; events pick games from it. Games filled in from Steam stay with their group. Custom games (not from Steam) are stored once and shared: another group adds one with **Add from library** instead of typing it in again, and every group shows the same details. Only the person who added a custom game and the installation admin can change it; the admin does that, and marks existing games as custom, under **Administration → Games**. Removing a custom game takes it off that group only; it is deleted once no group lists it.
- **Files**: share game installers, patches and maps with a download link per file; stored once and shared between groups. Not for private or sensitive data, and no malware.
- **Polls**: pick one, pick several, or rate every choice (definitely / would join / not interested).
- **Email**: invitations, vote requests and reminders with a personal link that signs the recipient in.
- **Automatic reminders**: before an answer deadline, before a poll closes and before an event starts, each sent once.
- **Sign-in**: email and password, or a one-time email link.
- **Servers** — connect a game server panel (CubeCoders AMP or Pterodactyl) to list everything running on it with
  live status, or add single servers by hand with address, password and a status you set yourself; describe the
  LAN-over-internet network your group uses (NetBird, ZeroTier, Tailscale…) so members can ask for access.

## Install with Docker

```bash
git clone https://github.com/hardhout/lan-party-planner.git
cd lan-party-planner
docker compose up -d --build
```

Open `http://<your-server>:3000`. The first visit asks you to create the admin
account. Everything is stored in `./data`; back up that folder (stop the
container first) to back up the whole installation.

## Install on TrueNAS SCALE

1. Create a dataset for the app's data, for example `/mnt/tank/apps/lan-party-planner`.
2. Go to **Apps → Discover Apps → ⋮ → Install via YAML** and paste:

```yaml
services:
  lan-party-planner:
    image: ghcr.io/hardhout/lan-party-planner:latest
    restart: unless-stopped
    ports:
      - "3000:3000"
    volumes:
      - /mnt/tank/apps/lan-party-planner:/data
    environment:
      TZ: Europe/Amsterdam
```

The image is built and published to the GitHub Container Registry by the
workflow in `.github/workflows/docker.yml` on every push to `main` in
`hardhout/lan-party-planner`. Make the package public in GitHub if others should
be able to pull it.

## Versioning

Every GitHub Actions build publishes a versioned image tag such as
`ghcr.io/hardhout/lan-party-planner:1.0.12` alongside `latest`. The number after
`1.0.` is the GitHub Actions run number, so it increases with each build. The
same version is baked into the app and shown on the sign-in/setup screens and at
the bottom of signed-in pages. The image also records the source commit in its
container metadata. Local builds show **Development build** unless you pass
`--build-arg APP_VERSION=<version>` to Docker.

## Cookies

LAN Party Planner sets one HTTP-only session cookie (`lpp_session`) strictly to
keep signed-in visitors authenticated. It uses no analytics, tracking, or
third-party cookies.

## Administration

The first account can open **Administration** from the account menu. The overview links to separate
**Settings**, **Groups**, **Games**, **Files**, and **Email history** screens. Access stays limited
to the installation admin; being a group organizer does not grant access. The existing `/admin`
address opens the overview.

## Configuration

Email and the app's web address can be set in the app (**Administration → Settings**, admin only) or with environment variables. Settings saved in the
app win over environment variables for email.

| Variable | Purpose | Default |
| --- | --- | --- |
| `DATA_DIR` | Folder that holds the database | `/data` in Docker |
| `PORT` | Port the app listens on | `3000` |
| `APP_URL` | Address used for links in emails, e.g. `https://lan.example.com` | address of the last sign-in |
| `MAX_UPLOAD_GB` | Largest single file on the Files page, in GB | `20` |
| `TZ` | Time zone for dates in emails | `UTC` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Outgoing email server | not set |
| `SMTP_SECURE` | `true` to use TLS from the start (port 465) | automatic |
| `TRUST_PROXY` | `true` only behind a trusted reverse proxy that replaces `X-Forwarded-For` | `false` |

Without email set up, the app still works: invitation links can be copied from
a group's **Members** page, and every message is listed under **Installation
settings → Recent emails**.

Put the app behind a reverse proxy with HTTPS if it is reachable from the
internet.

### Sign-in protection

Five failed password sign-ins from the same client address within 10 minutes
block further password attempts from that address for 15 minutes. The fifth
failure starts the lockout; even the correct password is not accepted until it
expires. A successful password sign-in clears that client's earlier failures.
One-time email sign-in links are not affected.

Attempts are counted inside the installation's database, using a hash of the
client address rather than the address itself. Inactive records are removed
after 24 hours. No external security service is required.

When using a reverse proxy, set `TRUST_PROXY=true` and configure the proxy to
**replace** incoming `X-Forwarded-For` headers with the actual client address.
Otherwise leave it `false`: trusting headers supplied directly by visitors
would let them evade the lockout. A proxy that makes every visitor share one
address can also make them share a lockout.

### Game lookup

When an organizer types a game name, the server asks the public Steam store for matching
titles to fill in the form. This needs no account or key. Without internet the lookup simply
reports that Steam can't be reached and games are added by hand as custom games.

### Server panels

On the Servers page an organizer can connect a control panel. You give the address players connect to
(host name or IP) and the panel's own address and sign-in details; the app lists the panel's game servers
under that address, each with its own port, and refreshes their status about once a minute while someone
is looking.

| Panel | What you enter | Notes |
| --- | --- | --- |
| CubeCoders AMP | Address of the AMP controller, a username and password | Use a separate AMP account without two-step sign-in whose role may only view instances. |
| Pterodactyl | Panel address and an account API key (`ptlc_…`) | Lists the servers that account can see. |

The sign-in details are stored in the installation's database (in `DATA_DIR`) and are never sent back to a
browser. They are only ever sent to the panel address they were entered for: changing a connection's panel,
address or account asks for the password or API key again. The app container must be able to reach the panel's address. Any organizer of a group can connect
a panel, which makes the app call the address they enter, so only make people organizer whom you trust on
your network. Other panels can be added in `src/lib/panels/`.

## Development

Requires Node.js 22.5 or newer (the database uses Node's built-in SQLite) and
[Bun](https://bun.sh) for installing packages.

```bash
bun install
bun run dev      # data goes to ./data.local (not committed)
bun run test
NITRO_PRESET=node-server bun run build && node .output/server/index.mjs
```
