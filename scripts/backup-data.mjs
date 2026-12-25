/**
 * Writes a consistent copy of saved-graphs.sqlite (shared gallery and short
 * links) into a directory, safely while the app is running:
 *
 *   node scripts/backup-data.mjs <directory>
 *
 * Reads GRAPHCULATOR_DATA_DIR like the app does (default ./data). VACUUM INTO
 * refuses to write to an existing file, so a backup is never overwritten.
 */
import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const target = process.argv[2];
if (!target) {
  console.error("Usage: node scripts/backup-data.mjs <directory>");
  process.exit(2);
}
const source = join(process.env.GRAPHCULATOR_DATA_DIR || join(process.cwd(), "data"), "saved-graphs.sqlite");
if (!existsSync(source)) {
  console.error(`No database at ${source}; nothing to back up.`);
  process.exit(1);
}
mkdirSync(target, { recursive: true });
const out = resolve(target, `saved-graphs-${new Date().toISOString().replace(/[:.]/g, "-")}.sqlite`);
const db = new DatabaseSync(source, { readOnly: true });
db.exec("PRAGMA busy_timeout = 5000");
db.prepare("VACUUM INTO ?").run(out);
db.close();
console.log(out);
