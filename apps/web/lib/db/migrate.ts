import "server-only";
import path from "node:path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { db, enableWalMode } from "./client";

export function runMigrations() {
  enableWalMode();

  const envFolder = process.env.MIGRATIONS_FOLDER;
  const migrationsFolder = envFolder
    ? path.resolve(/* turbopackIgnore: true */ envFolder)
    : path.join(process.cwd(), "drizzle");
  migrate(db, { migrationsFolder });
  ensureForkSchema();
}

/**
 * Fork-only repair: the archive migration originally shared the 0039 number
 * with upstream's MCP migration. Databases created after that collision can
 * miss `agent_sessions.archived_at`, so add it when it is absent.
 */
function ensureForkSchema() {
  const columns = db.$client
    .prepare("PRAGMA table_info(agent_sessions)")
    .all() as Array<{ name: string }>;
  if (!columns.some((column) => column.name === "archived_at")) {
    db.$client.exec("ALTER TABLE agent_sessions ADD COLUMN archived_at integer");
  }
}
