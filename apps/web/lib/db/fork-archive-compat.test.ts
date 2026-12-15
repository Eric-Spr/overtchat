import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { restoreLegacyArchive, setAsideLegacyArchive } from "./fork-archive-compat";

const FULL = path.resolve(__dirname, "../../drizzle");
const ARCHIVE_TAG = "0042_agent_session_archive";

let directory: string;
let sqlite: Database.Database;
let before: string;

beforeEach(() => {
  directory = mkdtempSync(path.join(tmpdir(), "overtchat-archive-compat-"));
  sqlite = new Database(path.join(directory, "chat.db"));
  sqlite.pragma("foreign_keys = OFF");
  // The folder the migrator saw before the archive migration existed.
  before = path.join(directory, "before");
  cpSync(FULL, before, { recursive: true });
  const journalPath = path.join(before, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
    entries: Array<{ tag: string }>;
  };
  journal.entries = journal.entries.slice(
    0,
    journal.entries.findIndex((entry) => entry.tag === ARCHIVE_TAG),
  );
  writeFileSync(journalPath, JSON.stringify(journal));
});

afterEach(() => {
  sqlite.close();
  rmSync(directory, { recursive: true, force: true });
});

/** What `runMigrations` does, against a plain handle. */
function run(folder = FULL) {
  setAsideLegacyArchive(sqlite, folder);
  migrate(drizzle({ client: sqlite }), { migrationsFolder: folder });
  restoreLegacyArchive(sqlite);
}

const columns = () =>
  (sqlite.prepare("PRAGMA table_info(agent_sessions)").all() as Array<{ name: string }>).map(
    (column) => column.name,
  );

const lastMigration = () =>
  (sqlite.prepare("SELECT max(created_at) AS at FROM __drizzle_migrations").get() as { at: number }).at;

function archiveDates() {
  return sqlite
    .prepare("SELECT id, archived_at AS at FROM agent_sessions ORDER BY id")
    .all();
}

/** A database as the fork's home server has it: older migrations, plus a hand-made column. */
function legacyDatabase() {
  migrate(drizzle({ client: sqlite }), { migrationsFolder: before });
  sqlite.exec("ALTER TABLE agent_sessions ADD COLUMN archived_at integer");
  const insert = sqlite.prepare(
    `INSERT INTO agent_sessions (id, workspace_id, provider_session_id, provider_session_path, archived_at)
     VALUES (?, 'w', ?, ?, ?)`,
  );
  insert.run("archived", "p1", "/p1", 1_700_000_000_000);
  insert.run("active", "p2", "/p2", null);
}

describe("fork archive compatibility", () => {
  it("fails without it on a database that already has the column", () => {
    legacyDatabase();
    let failure: unknown;
    try {
      migrate(drizzle({ client: sqlite }), { migrationsFolder: FULL });
    } catch (error) {
      failure = error;
    }
    // Drizzle wraps SQLite's own message as the cause.
    const message = [failure, (failure as { cause?: unknown } | undefined)?.cause]
      .map((item) => (item instanceof Error ? item.message : ""))
      .join(" ");
    expect(message).toMatch(/duplicate column/i);
  });

  it("migrates a database that has the column by hand and keeps its archive", () => {
    legacyDatabase();
    run();
    expect(columns()).toContain("archived_at");
    expect(columns()).not.toContain("archived_at_legacy");
    expect(archiveDates()).toEqual([
      { id: "active", at: null },
      { id: "archived", at: 1_700_000_000_000 },
    ]);
    const journal = JSON.parse(readFileSync(path.join(FULL, "meta", "_journal.json"), "utf8")) as {
      entries: Array<{ tag: string; when: number }>;
    };
    expect(lastMigration()).toBe(journal.entries.at(-1)!.when);
  });

  it("is a no-op when started again", () => {
    legacyDatabase();
    run();
    run();
    run();
    expect(columns().filter((name) => name === "archived_at")).toHaveLength(1);
    expect(columns()).not.toContain("archived_at_legacy");
    expect(archiveDates()).toContainEqual({ id: "archived", at: 1_700_000_000_000 });
  });

  it("migrates a fresh database", () => {
    run();
    expect(columns()).toContain("archived_at");
    expect(columns()).not.toContain("archived_at_legacy");
  });

  it("migrates a database that never had the column", () => {
    migrate(drizzle({ client: sqlite }), { migrationsFolder: before });
    expect(columns()).not.toContain("archived_at");
    run();
    expect(columns()).toContain("archived_at");
  });

  it("finishes after an interruption between the two steps", () => {
    legacyDatabase();
    setAsideLegacyArchive(sqlite, FULL);
    migrate(drizzle({ client: sqlite }), { migrationsFolder: FULL });
    // The process stopped here; the old dates still sit in the set-aside column.
    expect(columns()).toContain("archived_at_legacy");
    run();
    expect(columns()).not.toContain("archived_at_legacy");
    expect(archiveDates()).toContainEqual({ id: "archived", at: 1_700_000_000_000 });
  });

  it("puts the column back when the migration did not run", () => {
    legacyDatabase();
    setAsideLegacyArchive(sqlite, FULL);
    expect(columns()).not.toContain("archived_at");
    restoreLegacyArchive(sqlite);
    expect(columns()).toContain("archived_at");
    expect(archiveDates()).toContainEqual({ id: "archived", at: 1_700_000_000_000 });
  });

  it("leaves a database alone that already ran the archive migration", () => {
    run();
    sqlite
      .prepare(
        `INSERT INTO agent_sessions (id, workspace_id, provider_session_id, provider_session_path, archived_at)
         VALUES ('a', 'w', 'p', '/p', 42)`,
      )
      .run();
    setAsideLegacyArchive(sqlite, FULL);
    expect(columns()).toContain("archived_at");
    expect(columns()).not.toContain("archived_at_legacy");
    expect(archiveDates()).toEqual([{ id: "a", at: 42 }]);
  });
});
