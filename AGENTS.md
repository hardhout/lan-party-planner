<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- **Data lives inside the install.** All data is in one SQLite file under `DATA_DIR`, opened through Node's built-in `node:sqlite` in `src/lib/db.server.ts`. Do not add Lovable Cloud, Supabase or any hosted database. Why: every installed copy must run without outside accounts.
- **Deploy target is a Node server in Docker** (`NITRO_PRESET=node-server`, see `Dockerfile`). Server code may use Node APIs; Lovable's own publish target cannot keep the database. Why: the app is distributed for Docker and TrueNAS.
- **Sign-in is the app's own** cookie session (`src/lib/auth.server.ts`). Every server function checks its caller with `requireUser`, `requireMember`, `requireOrganizer` or `requireAdmin`; route guards protect only the screens.
- **All email goes through `sendMail`** (`src/lib/mail.server.ts`, SMTP via nodemailer) so it is recorded in the outbox; who gets a message and when is decided in `src/lib/notify.server.ts`.
- **No remote assets.** Fonts, icons and images ship in the repo (`public/`); no CDNs or web-font links. Why: it must work on a LAN without internet.
- **Uploaded event images stay local.** Store bounded raster uploads in the installation's SQLite file and return them only to group members; never send them to a CDN. Why: backups stay self-contained and private.
- **Nothing personal in the repo.** No seeded users, groups or addresses; a fresh install starts at the first-run setup.
- **Game server panels are read through `src/lib/panels/`.** One reader per panel (`<panel>.server.ts`) registered in `registry.server.ts`, with its label in `src/lib/panel-fields.ts`; the rest of the app only sees `PanelInstance` rows kept in SQLite by `sync.server.ts`. Panel sign-in details are stored in the install, never returned to the browser, and calls go through `panelJson` (short timeout, no redirects, soft failure). Why: installers run different panels, and pages must load when a panel is down.
- **Internet lookups are optional extras.** Server-side calls to outside services (the Steam game lookup in `src/lib/steam.server.ts`; not a panel an organizer connects) must need no account or key, time out quickly and fail soft, and nothing fetched remotely is shown as an image. Why: the app must stay fully usable on a LAN without internet.
- **What members may add is decided in `src/lib/permissions.ts` and saved through `src/lib/contrib.server.ts`.** Server functions for games, servers, polls, files and invitations call `contributor()` and then apply or `propose()`; what waits for approval lives only in the `proposals` table and reaches its real table on approval. Why: no other query ever has to filter unapproved content.
- **Shared files are plain files under `DATA_DIR/files`**, named by a random id with their real name in the `files` table (one row per file for the whole install; `group_files` says which groups list it, changed only through `src/lib/library.server.ts`; a file with no group left is deleted), written and read only through `src/lib/files.server.ts` as streams (upload: `src/routes/api/files.upload.ts`, download: `src/routes/f.$token.ts`). The download route is the one place reachable without sign-in and always answers as an attachment. Why: files are far too large for SQLite or memory, and the user chose link-only downloads for non-sensitive content.
- **Games are one row per game for the whole install** (`games`, no group column); `group_games` says which groups list a game, changed only through `src/lib/game-library.server.ts`. A game with `custom = 1` (not from Steam) is shared and may be listed by several groups; any other game stays with one group. Who may edit a game is `gameEdit()` in `src/lib/permissions.ts`; a game no group lists is deleted. `game_files` says which shared files belong to a custom game (changed only through `game-library.server.ts`); a group sees a file's download link only when it lists that file. Why: custom games are typed in once and stay the same everywhere.

- **Administration uses nested `/admin` routes** with one admin-only parent layout and separate screens for existing controls. Why: administration stays navigable as the installation grows; server functions still enforce `requireAdmin`.
