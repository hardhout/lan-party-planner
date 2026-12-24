// Embedded SQLite database stored inside the installation (DATA_DIR).
// Uses Node's built-in SQLite so the app needs no outside database service.
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

let db: DatabaseSync | undefined;

// A game is stored once. `custom` games (not from Steam) are shared: any group may list them.
const GAMES = `
  id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', genre TEXT NOT NULL DEFAULT '',
  release_year INTEGER, min_players INTEGER, max_players INTEGER,
  multiplayer_type TEXT NOT NULL DEFAULT '', platform TEXT NOT NULL DEFAULT '',
  install_notes TEXT NOT NULL DEFAULT '', buy_download_url TEXT NOT NULL DEFAULT '',
  needs_network INTEGER NOT NULL DEFAULT 0, custom INTEGER NOT NULL DEFAULT 0,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL, created_at TEXT NOT NULL DEFAULT ''
`;
const GAME_COLUMNS = ["id", "name", "description", "genre", "release_year", "min_players", "max_players", "multiplayer_type",
  "platform", "install_notes", "buy_download_url", "needs_network", "created_by", "created_at"];

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  password_hash TEXT, is_admin INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS login_tokens (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL, used_at TEXT
);
CREATE TABLE IF NOT EXISTS login_attempts (
  client_hash TEXT PRIMARY KEY, failures INTEGER NOT NULL DEFAULT 0,
  window_started_at TEXT NOT NULL, locked_until TEXT, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS groups (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS memberships (
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member', joined_at TEXT NOT NULL,
  PRIMARY KEY (group_id, user_id)
);
CREATE TABLE IF NOT EXISTS invitations (
  id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  email TEXT NOT NULL, token TEXT NOT NULL UNIQUE, invited_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL, expires_at TEXT NOT NULL, accepted_at TEXT
);
CREATE TABLE IF NOT EXISTS games (${GAMES});
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL DEFAULT 'physical',
  location TEXT NOT NULL DEFAULT '', starts_at TEXT NOT NULL, ends_at TEXT, rsvp_deadline TEXT,
  created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS rsvps (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL, updated_at TEXT NOT NULL,
  PRIMARY KEY (event_id, user_id)
);
CREATE TABLE IF NOT EXISTS event_games (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  PRIMARY KEY (event_id, game_id)
);
CREATE TABLE IF NOT EXISTS polls (
  id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  event_id TEXT REFERENCES events(id) ON DELETE CASCADE,
  question TEXT NOT NULL, mode TEXT NOT NULL DEFAULT 'single', closes_at TEXT,
  created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS poll_options (
  id TEXT PRIMARY KEY, poll_id TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  label TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS poll_votes (
  poll_id TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  option_id TEXT NOT NULL REFERENCES poll_options(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  value INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (option_id, user_id)
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS outbox (
  id TEXT PRIMARY KEY, to_email TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL,
  status TEXT NOT NULL, error TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reminder_log (
  kind TEXT NOT NULL, ref_id TEXT NOT NULL, user_id TEXT NOT NULL, sent_at TEXT NOT NULL,
  PRIMARY KEY (kind, ref_id, user_id)
);
CREATE TABLE IF NOT EXISTS servers (
  id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  game_id TEXT REFERENCES games(id) ON DELETE SET NULL,
  name TEXT NOT NULL, address TEXT NOT NULL, join_password TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'online', reach TEXT NOT NULL DEFAULT 'internet',
  notes TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS server_hosts (
  id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  name TEXT NOT NULL, address TEXT NOT NULL, panel TEXT NOT NULL, panel_url TEXT NOT NULL,
  panel_user TEXT NOT NULL DEFAULT '', panel_secret TEXT NOT NULL DEFAULT '',
  reach TEXT NOT NULL DEFAULT 'internet', last_sync_at TEXT, last_error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS networks (
  group_id TEXT PRIMARY KEY REFERENCES groups(id) ON DELETE CASCADE,
  name TEXT NOT NULL, instructions TEXT NOT NULL DEFAULT '', download_url TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS network_requests (
  id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', reply TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL, decided_at TEXT,
  UNIQUE (group_id, user_id)
);
CREATE TABLE IF NOT EXISTS proposals (
  id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  area TEXT NOT NULL, target_id TEXT, payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', reply TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL, decided_at TEXT
);
CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', size INTEGER NOT NULL,
  blob TEXT NOT NULL UNIQUE, token TEXT NOT NULL UNIQUE, downloads INTEGER NOT NULL DEFAULT 0,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS join_links (
  id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  event_id TEXT REFERENCES events(id) ON DELETE CASCADE, token TEXT NOT NULL UNIQUE,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL, created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS join_links_group ON join_links (group_id) WHERE event_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS join_links_event ON join_links (event_id) WHERE event_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS join_signups (
  token_hash TEXT PRIMARY KEY, join_token TEXT NOT NULL, email TEXT NOT NULL, name TEXT NOT NULL,
  password_hash TEXT NOT NULL, expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS group_files (
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  added_by TEXT REFERENCES users(id) ON DELETE SET NULL, added_at TEXT NOT NULL,
  PRIMARY KEY (group_id, file_id)
);
CREATE TABLE IF NOT EXISTS game_files (
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  added_by TEXT REFERENCES users(id) ON DELETE SET NULL, added_at TEXT NOT NULL,
  PRIMARY KEY (game_id, file_id)
);
CREATE TABLE IF NOT EXISTS group_games (
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  added_by TEXT REFERENCES users(id) ON DELETE SET NULL, added_at TEXT NOT NULL,
  PRIMARY KEY (group_id, game_id)
);
`;

/**
 * Games used to belong to one group. They now sit in one table for the whole installation and groups list
 * them through group_games; every existing game stays in its group, as a game that is not shared.
 * Foreign keys are off while the table is replaced, so events and servers keep pointing at their games.
 */
function shareGames(conn: DatabaseSync): void {
  const old = new Set((conn.prepare("PRAGMA table_info(games)").all() as { name: string }[]).map((c) => c.name));
  if (!old.has("group_id")) return;
  const columns = GAME_COLUMNS.filter((c) => old.has(c)).join(", ");
  conn.exec("PRAGMA foreign_keys = OFF");
  try {
    conn.exec("BEGIN");
    conn.exec(`
      CREATE TABLE games_library (${GAMES});
      INSERT INTO games_library (${columns}) SELECT ${columns} FROM games;
      INSERT OR IGNORE INTO group_games (group_id, game_id, added_by, added_at)
        SELECT group_id, id, ${old.has("created_by") ? "created_by" : "NULL"}, ${old.has("created_at") ? "created_at" : "''"}
        FROM games WHERE group_id IN (SELECT id FROM groups);
      DROP TABLE games;
      ALTER TABLE games_library RENAME TO games;
    `);
    if (conn.prepare("PRAGMA foreign_key_check").all().length > 0) throw new Error("Moving the games failed a consistency check.");
    conn.exec("COMMIT");
  } catch (error) {
    conn.exec("ROLLBACK");
    throw error;
  } finally {
    conn.exec("PRAGMA foreign_keys = ON");
  }
}

export function dataDir(): string {
  return resolve(process.env["DATA_DIR"] ?? join(process.cwd(), "data.local"));
}

export function getDb(): DatabaseSync {
  if (db) return db;
  const sqlite = process.getBuiltinModule("node:sqlite");
  if (!sqlite) throw new Error("This app needs Node.js 22.5 or newer (built-in SQLite).");
  const dir = dataDir();
  mkdirSync(dir, { recursive: true });
  const conn = new sqlite.DatabaseSync(join(dir, "lan-party-planner.db"));
  conn.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  conn.exec(SCHEMA);
  // Additive upgrades keep existing installations and events intact.
  const eventColumns = new Set((conn.prepare("PRAGMA table_info(events)").all() as { name: string }[]).map((c) => c.name));
  const gameColumns = new Set((conn.prepare("PRAGMA table_info(games)").all() as { name: string }[]).map((c) => c.name));
  const serverColumns = new Set((conn.prepare("PRAGMA table_info(servers)").all() as { name: string }[]).map((c) => c.name));
  const groupColumns = new Set((conn.prepare("PRAGMA table_info(groups)").all() as { name: string }[]).map((c) => c.name));
  const fileColumns = new Set((conn.prepare("PRAGMA table_info(files)").all() as { name: string }[]).map((c) => c.name));
  conn.exec("BEGIN");
  try {
    // What members may add themselves: 'off' (organizers only), 'review' (after approval) or 'open'.
    for (const column of ["member_polls", "member_games", "member_servers", "member_files", "member_invites"]) {
      if (!groupColumns.has(column)) conn.exec(`ALTER TABLE groups ADD COLUMN ${column} TEXT NOT NULL DEFAULT 'off'`);
    }
    // Who added a game or server, so members can change only their own.
    if (!gameColumns.has("created_by")) conn.exec("ALTER TABLE games ADD COLUMN created_by TEXT REFERENCES users(id) ON DELETE SET NULL");
    if (!serverColumns.has("created_by")) conn.exec("ALTER TABLE servers ADD COLUMN created_by TEXT REFERENCES users(id) ON DELETE SET NULL");
    for (const column of ["invitation_image", "voice_url", "messenger_url"]) {
      if (!eventColumns.has(column)) conn.exec(`ALTER TABLE events ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''`);
    }
    if (!gameColumns.has("buy_download_url")) conn.exec("ALTER TABLE games ADD COLUMN buy_download_url TEXT NOT NULL DEFAULT ''");
    if (!gameColumns.has("needs_network")) conn.exec("ALTER TABLE games ADD COLUMN needs_network INTEGER NOT NULL DEFAULT 0");
    // Servers read from a control panel point at their connection; servers added by hand have none.
    if (!serverColumns.has("host_id")) conn.exec("ALTER TABLE servers ADD COLUMN host_id TEXT REFERENCES server_hosts(id) ON DELETE CASCADE");
    if (!serverColumns.has("external_id")) conn.exec("ALTER TABLE servers ADD COLUMN external_id TEXT NOT NULL DEFAULT ''");
    if (!serverColumns.has("players")) conn.exec("ALTER TABLE servers ADD COLUMN players TEXT NOT NULL DEFAULT ''");
    if (!serverColumns.has("hidden")) conn.exec("ALTER TABLE servers ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0");
    conn.exec("CREATE UNIQUE INDEX IF NOT EXISTS servers_host_external ON servers (host_id, external_id) WHERE host_id IS NOT NULL");
    // Files used to belong to one group. They now sit in one library for the whole installation and
    // groups list them through group_files; every existing file stays listed in the group it was in.
    if (fileColumns.has("group_id")) {
      conn.exec(`
        CREATE TEMP TABLE file_links AS SELECT group_id, id, created_by, created_at FROM files;
        CREATE TABLE files_library (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', size INTEGER NOT NULL,
          blob TEXT NOT NULL UNIQUE, token TEXT NOT NULL UNIQUE, downloads INTEGER NOT NULL DEFAULT 0,
          created_by TEXT REFERENCES users(id) ON DELETE SET NULL, created_at TEXT NOT NULL
        );
        INSERT INTO files_library SELECT id, name, note, size, blob, token, downloads, created_by, created_at FROM files;
        DROP TABLE files;
        ALTER TABLE files_library RENAME TO files;
        INSERT OR IGNORE INTO group_files (group_id, file_id, added_by, added_at) SELECT group_id, id, created_by, created_at FROM file_links;
        DROP TABLE file_links;
      `);
    }
    if (!gameColumns.has("custom")) conn.exec("ALTER TABLE games ADD COLUMN custom INTEGER NOT NULL DEFAULT 0");
    conn.exec("COMMIT");
  } catch (error) {
    conn.exec("ROLLBACK");
    conn.close();
    throw error;
  }
  try {
    shareGames(conn);
  } catch (error) {
    conn.close();
    throw error;
  }
  db = conn;
  return conn;
}

type P = SQLInputValue;
export function all<T>(sql: string, ...params: P[]): T[] {
  return getDb().prepare(sql).all(...params) as T[];
}
export function one<T>(sql: string, ...params: P[]): T | undefined {
  return getDb().prepare(sql).get(...params) as T | undefined;
}
export function run(sql: string, ...params: P[]): void {
  getDb().prepare(sql).run(...params);
}
export const now = (): string => new Date().toISOString();
export const uid = (): string => crypto.randomUUID();

export function getSetting(key: string): string | undefined {
  return one<{ value: string }>("SELECT value FROM settings WHERE key = ?", key)?.value;
}
export function setSetting(key: string, value: string): void {
  run(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    key,
    value,
  );
}
