import fs from "node:fs";
import path from "node:path";
import type { Database } from "better-sqlite3";

/**
 * Fork-only. Fork releases before 0.39.0-7 gave `agent_sessions` its
 * `archived_at` column by hand, outside the numbered migrations. The archive
 * migration now is `0042_agent_session_archive`, which adds the same column and
 * fails with "duplicate column name" on a database that already has it.
 *
 * `setAsideLegacyArchive` runs before the migrator and renames such a column
 * out of the way while the migration is still pending. `restoreLegacyArchive`
 * runs after it and carries the archive dates over to the column the migration
 * made. Each step is safe to repeat, and either one can be interrupted: the
 * second looks only at which columns exist.
 */
const ARCHIVE_MIGRATION_TAG = "0042_agent_session_archive";
const TABLE = "agent_sessions";
const COLUMN = "archived_at";
const LEGACY_COLUMN = "archived_at_legacy";

function hasColumn(sqlite: Database, name: string): boolean {
  const columns = sqlite.prepare(`PRAGMA table_info(${TABLE})`).all() as Array<{
    name: string;
  }>;
  return columns.some((column) => column.name === name);
}

/** Whether the migrator has yet to run the archive migration on this database. */
function archiveMigrationPending(
  sqlite: Database,
  migrationsFolder: string,
): boolean {
  const journal = JSON.parse(
    fs.readFileSync(path.join(migrationsFolder, "meta", "_journal.json"), "utf8"),
  ) as { entries: Array<{ tag: string; when: number }> };
  const entry = journal.entries.find((item) => item.tag === ARCHIVE_MIGRATION_TAG);
  // A folder without the migration never runs it.
  if (!entry) return false;
  const migrations = sqlite
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'",
    )
    .get();
  if (!migrations) return true;
  // The migrator runs every migration newer than the latest one it has recorded.
  const last = sqlite
    .prepare("SELECT max(created_at) AS at FROM __drizzle_migrations")
    .get() as { at: number | null };
  return (last.at ?? 0) < entry.when;
}

export function setAsideLegacyArchive(
  sqlite: Database,
  migrationsFolder: string,
): void {
  if (!hasColumn(sqlite, COLUMN) || hasColumn(sqlite, LEGACY_COLUMN)) return;
  if (!archiveMigrationPending(sqlite, migrationsFolder)) return;
  sqlite.exec(`ALTER TABLE ${TABLE} RENAME COLUMN ${COLUMN} TO ${LEGACY_COLUMN}`);
}

export function restoreLegacyArchive(sqlite: Database): void {
  if (!hasColumn(sqlite, LEGACY_COLUMN)) return;
  if (hasColumn(sqlite, COLUMN)) {
    sqlite.exec(
      `UPDATE ${TABLE} SET ${COLUMN} = ${LEGACY_COLUMN}
       WHERE ${LEGACY_COLUMN} IS NOT NULL AND ${COLUMN} IS NULL`,
    );
    sqlite.exec(`ALTER TABLE ${TABLE} DROP COLUMN ${LEGACY_COLUMN}`);
  } else {
    // The migration did not run: put the column back where the app reads it.
    sqlite.exec(`ALTER TABLE ${TABLE} RENAME COLUMN ${LEGACY_COLUMN} TO ${COLUMN}`);
  }
}
