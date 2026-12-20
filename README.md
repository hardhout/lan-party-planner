# LAN Party Planner

Plan LAN parties with your gaming group without chasing anyone through chat:
pick a date, vote on games, see who's coming, and let reminders go only to the
people who haven't answered yet.

Self-hosted and self-contained: one container, one data folder, no outside
accounts or database services.

## License

LAN Party Planner is licensed under the [MIT License](LICENSE). You may download,
use, modify and redistribute it, including for commercial use. Copies and
substantial portions must retain the copyright and license notice. The software
is provided without warranty. Third-party dependencies retain their own licenses.

## Features

- **Groups**: one installation serves several separate groups, each with its own members, events, games and polls.
- **Invitation only**: organizers invite people by email; there is no open sign-up.
- **Events**: in person, online or both, with yes / maybe / no answers and an optional answer deadline.
- **Games library**: a permanent collection per group, with install notes; events pick games from it.
- **Polls**: pick one, pick several, or rate every choice (definitely / would join / not interested).
- **Email**: invitations, vote requests and reminders with a personal link that signs the recipient in.
- **Automatic reminders**: before an answer deadline, before a poll closes and before an event starts, each sent once.
- **Sign-in**: email and password, or a one-time email link.
- **Servers** — list your game servers with address, password and a status you set by hand, and describe the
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

## Configuration

Email and the app's web address can be set in the app (**Installation
settings**, admin only) or with environment variables. Settings saved in the
app win over environment variables for email.

| Variable | Purpose | Default |
| --- | --- | --- |
| `DATA_DIR` | Folder that holds the database | `/data` in Docker |
| `PORT` | Port the app listens on | `3000` |
| `APP_URL` | Address used for links in emails, e.g. `https://lan.example.com` | address of the last sign-in |
| `TZ` | Time zone for dates in emails | `UTC` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Outgoing email server | not set |
| `SMTP_SECURE` | `true` to use TLS from the start (port 465) | automatic |

Without email set up, the app still works: invitation links can be copied from
a group's **Members** page, and every message is listed under **Installation
settings → Recent emails**.

Put the app behind a reverse proxy with HTTPS if it is reachable from the
internet.

### Game lookup

When an organizer types a game name, the server asks the public Steam store for matching
titles to fill in the form. This needs no account or key. Without internet the lookup simply
reports that Steam can't be reached and games are added by hand as custom games.

## Development

Requires Node.js 22.5 or newer (the database uses Node's built-in SQLite) and
[Bun](https://bun.sh) for installing packages.

```bash
bun install
bun run dev      # data goes to ./data.local (not committed)
bun run test
NITRO_PRESET=node-server bun run build && node .output/server/index.mjs
```
