import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));
const lib = (name: string) => JSON.stringify(new URL(name, import.meta.url).href);

/** Runs a snippet in its own process, from its own empty working directory -- as a freshly deployed container would. */
function deploy(dataDir: string, code: string): string {
  const cwd = mkdtempSync(join(tmpdir(), "graphculator-container-"));
  try {
    const out = execFileSync(
      process.execPath,
      ["--no-warnings", "--experimental-strip-types", "--experimental-loader", join(root, "scripts/jsx-test-loader.mjs"), "--input-type=module", "-e", code],
      { cwd, env: { ...process.env, NODE_OPTIONS: "", NODE_TEST_CONTEXT: "", GRAPHCULATOR_DATA_DIR: dataDir }, encoding: "utf8" },
    );
    assert.equal(existsSync(join(cwd, "data")), false, "nothing is written to ./data when GRAPHCULATOR_DATA_DIR is set");
    return out;
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

const STATE = { v: 1, rows: [], viewport: { xMin: 0, xMax: 1, yMin: 0, yMax: 1 } };

test("gallery entries and short links in GRAPHCULATOR_DATA_DIR survive a new process in a new directory, and can be backed up", () => {
  const dataDir = mkdtempSync(join(tmpdir(), "graphculator-data-"));
  const backups = join(dataDir, "backups");
  try {
    deploy(
      dataDir,
      `const g = await import(${lib("./saved-graphs.ts")}); const s = await import(${lib("./short-links.ts")});
       const db = await g.getGalleryDb(); s.ensureShortLinksSchema(db);
       g.insertSavedGraphRecord(db, { id: "g1", title: "Kept", createdAt: 1, kind: "multi", state: ${JSON.stringify(STATE)} });
       s.insertShortLink(db, { id: "abc", kind: "multi", encodedState: "z:1", createdAt: 1 });`,
    );
    const out = deploy(
      dataDir,
      `const g = await import(${lib("./saved-graphs.ts")}); const s = await import(${lib("./short-links.ts")});
       const db = await g.getGalleryDb();
       console.log(JSON.stringify([g.listSavedGraphRecords(db).map((r) => r.title), s.resolveShortLinkTarget(db, "abc")]));`,
    );
    assert.deepEqual(JSON.parse(out), [["Kept"], "/graphing#z:1"]);

    execFileSync(process.execPath, ["--no-warnings", join(root, "scripts/backup-data.mjs"), backups], { env: { ...process.env, NODE_OPTIONS: "", GRAPHCULATOR_DATA_DIR: dataDir } });
    const [file] = readdirSync(backups);
    const copy = new DatabaseSync(join(backups, file!), { readOnly: true });
    assert.equal((copy.prepare("SELECT COUNT(*) AS n FROM short_links").get() as { n: number }).n, 1);
    assert.equal((copy.prepare("SELECT COUNT(*) AS n FROM saved_graphs").get() as { n: number }).n, 1);
    copy.close();
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
  }
});
