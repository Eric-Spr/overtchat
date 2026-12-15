import "server-only";
import path from "node:path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { db, enableWalMode } from "./client";
import { restoreLegacyArchive, setAsideLegacyArchive } from "./fork-archive-compat";

export function runMigrations() {
  enableWalMode();

  const envFolder = process.env.MIGRATIONS_FOLDER;
  const migrationsFolder = envFolder
    ? path.resolve(/* turbopackIgnore: true */ envFolder)
    : path.join(process.cwd(), "drizzle");
  // Fork-only: databases that got `archived_at` outside the migrations.
  setAsideLegacyArchive(db.$client, migrationsFolder);
  migrate(db, { migrationsFolder });
  restoreLegacyArchive(db.$client);
}
