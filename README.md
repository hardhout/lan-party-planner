# LAN Party Planner

A self-hosted app for casual LAN parties and game nights with friends, family and colleagues. Organize mixed groups, choose games and see who's coming — no tickets, fees or payments.

One container, one data folder. No hosted database or outside accounts required. A fresh installation starts empty.

## Features

- **Groups & members:** separate groups, joining by email invitation or by a join link, and reuse of people from your other groups.
- **Join links:** organizers and the admin can create one permanent link per group and per event; anyone who opens it becomes a member after confirming their email address (needs SMTP). Organizers and the admin are emailed on every join. A link can be replaced or turned off, and an event's link stops 2 days after the event.
- **Events:** Going / Maybe / No responses, deadlines, invitation images, calendar export, voice and messenger links.
- **Games:** Steam lookup or custom entries, genre tags, required player limits and buy/download links (an attached file is enough for custom games). Events warn when Going + Maybe exceeds a game's limit.
- **Files:** upload or reuse existing files; attach installers and patches to custom games. Custom games and files can be shared between groups without duplicating them.
- **Polls & email:** single-choice, multiple-choice and rating polls; email invitations, vote requests and automatic reminders.
- **Servers & network:** manual game servers or status from AMP/Pterodactyl, plus requests for LAN-over-internet access.
- **Permissions:** organizers decide whether members can add games, files, polls, servers and invitations directly or with approval. Members manage only their own contributions; panel connections remain organizer-only.
- **Administration:** the first account manages settings, groups, games, files and email history. Group organizers do not have admin access; the admin can visibly join any group as an organizer.

## Install with Docker

```bash
git clone https://github.com/hardhout/lan-party-planner.git
cd lan-party-planner
docker compose up -d --build
```

Open `http://<your-server>:3000` and create the admin account. Data is stored in `./data`; stop the container before backing up that folder.

## Install on TrueNAS SCALE

Create a data dataset, then open **Apps → Discover Apps → ⋮ → Install via YAML**. Adjust the volume path:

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

Open `http://<your-server>:3000`. Stop the app before backing up its data dataset. The GitHub workflow publishes the image on pushes to `main`; the GHCR package must be public for anyone to pull it.

## Configuration

Set email and the public app address under **Administration → Settings**, or use environment variables. Saved email settings take precedence.

| Variable | Purpose | Default |
| --- | --- | --- |
| `DATA_DIR` | Database and files folder | `/data` in Docker |
| `PORT` | Listening port | `3000` |
| `APP_URL` | Public address for email links | Last sign-in address |
| `MAX_UPLOAD_GB` | Maximum size per uploaded file | `20` |
| `TZ` | Time zone for email dates | `UTC` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Outgoing email settings | Not set |
| `SMTP_SECURE` | `true` for immediate TLS (port 465) | Automatic |
| `TRUST_PROXY` | Trust a proxy's replacement `X-Forwarded-For` header | `false` |

Without SMTP, copy invitation links from **Members**; email attempts appear under **Administration → Email history**. Use HTTPS when exposing the app to the internet.

### Large uploads behind a proxy

The proxy needs its own upload limit. In Nginx Proxy Manager, add this under the app's **Proxy Host → Advanced** to match the default 20 GB limit:

```nginx
client_max_body_size 20G;
```

## Files & security

- **Never share private, sensitive or classified data.** Downloads are unencrypted, require no sign-in and are accessible to anyone with the link.
- **No viruses or malware.** Uploaders confirm this; the app does not scan files. Only download trusted files and scan them yourself.
- Files are stored once under `DATA_DIR/files`. Removing one from a group leaves other groups' copies available; it is deleted when no group lists it. Admins can delete it installation-wide.
- Only file descriptions can be edited; names and contents require a new upload. Descriptions are shared across groups. Shared custom games are editable only by their creator and the admin.
- Sign-in supports passwords and one-time email links. Five failed password attempts from one client within 10 minutes trigger a 15-minute password lockout.
- Enable `TRUST_PROXY` only when a trusted proxy **replaces** incoming `X-Forwarded-For` headers with the real client address.
- One essential HTTP-only cookie keeps you signed in. No tracking or third-party cookies.

See [SECURITY.md](SECURITY.md) for vulnerability reporting.

## Optional integrations

Steam lookup needs internet access but no account or key; games can always be added manually. Panel connections require the app to reach the panel:

| Panel | Credentials |
| --- | --- |
| CubeCoders AMP | Controller URL and a dedicated, view-only account without two-step sign-in |
| Pterodactyl | Panel URL and an account API key (`ptlc_…`) |

Panel credentials stay in the local database and are never returned to the browser. Status refreshes about once a minute while viewing the page. Only give organizer access to people you trust to connect services on your network.

## Versions & development

GitHub Actions publishes `latest` and `1.0.<run-number>` image tags. The app footer shows the installed version; local builds show **Development build** unless given `--build-arg APP_VERSION=<version>`. TrueNAS's custom-app revision is separate from the app version.

Development requires Node.js 22.5+ and [Bun](https://bun.sh):

```bash
bun install
bun run dev      # local data: ./data.local
bun run test
NITRO_PRESET=node-server bun run build && node .output/server/index.mjs
```

## License

[MIT](LICENSE) — use, modify and redistribute with the license notice retained. Provided without warranty; dependencies keep their own licenses.
