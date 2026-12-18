import assert from "node:assert/strict";
import { test } from "node:test";
import { GALLERY_SEEDS } from "./gallery-seeds.ts";
import { buildReopenUrl } from "./gallery-links.ts";
import { MAX_DEPTH, MAX_OBJECT_KEYS, validateGallerySave } from "./gallery-state-validation.ts";

test("every built-in seed validates for its own kind", () => {
  for (const s of GALLERY_SEEDS) assert.equal(validateGallerySave(s.title, s.kind, s.state), null, s.id);
});

test("object key count and nesting depth are limited", () => {
  const many = Object.fromEntries(Array.from({ length: MAX_OBJECT_KEYS + 1 }, (_, i) => [`k${i}`, 1]));
  assert.match(validateGallerySave("t", "multi", { ...GALLERY_SEEDS[0]!.state, extra: many })!, /state\.extra has 501 keys/);
  let deep: unknown = 1;
  for (let i = 0; i < MAX_DEPTH + 2; i++) deep = { a: deep };
  assert.match(validateGallerySave("t", "multi", { ...GALLERY_SEEDS[0]!.state, extra: deep })!, /nested deeper than 12 levels/);
});

test("non-object state is rejected", () => {
  assert.equal(validateGallerySave("t", "multi", []), "state must be a JSON object");
});

test("buildReopenUrl: unset or non-http(s) base gives undefined; a path prefix is kept; every kind builds", () => {
  const seed = GALLERY_SEEDS[0]!;
  assert.equal(buildReopenUrl(seed.kind, seed.state, undefined), undefined);
  assert.equal(buildReopenUrl(seed.kind, seed.state, "  "), undefined);
  assert.equal(buildReopenUrl(seed.kind, seed.state, "ftp://x.test"), undefined);
  assert.equal(buildReopenUrl(seed.kind, seed.state, "not a url"), undefined);
  assert.match(buildReopenUrl(seed.kind, seed.state, "https://x.test/app/")!, /^https:\/\/x\.test\/app\/graphing#z:/);
  for (const s of GALLERY_SEEDS) assert.match(buildReopenUrl(s.kind, s.state, "https://x.test")!, /^https:\/\/x\.test\/[a-z0-9]+(\?tab=[a-z-]+)?#z:/, s.id);
});

test("a rejected state names the field that is actually wrong, not an unrelated array's first element", () => {
  const seed = GALLERY_SEEDS.find((s) => s.kind === "multi")!;
  const rows = Array.from({ length: 50 }, () => ({ ...(seed.state as any).rows[0] }));
  assert.match(validateGallerySave("t", "multi", { ...seed.state, rows, viewport: "bad" })!, /^state\.viewport has the wrong type/);
  const badRow = rows.map((r, i) => (i === 7 ? { ...r, source: 5 } : r));
  assert.match(validateGallerySave("t", "multi", { ...seed.state, rows: badRow })!, /^state\.rows\[7\]\.source /);
});

test("locating the problem in a rejected near-cap state is bounded (one fixed amount of work, not one probe per element)", () => {
  const seed = GALLERY_SEEDS.find((s) => s.kind === "multi")!;
  const rows = Array.from({ length: 3000 }, () => ({ ...(seed.state as any).rows[0], source: "x" }));
  rows[2999] = { source: 5 };
  const t0 = performance.now();
  const msg = validateGallerySave("t", "multi", { ...seed.state, rows })!;
  assert.ok(performance.now() - t0 < 400, `took ${performance.now() - t0}ms`);
  assert.match(msg, /^state\.rows|^state does not match/);
});

test("very long object keys are clipped in rejection messages", () => {
  const seed = GALLERY_SEEDS.find((s) => s.kind === "multi")!;
  const msg = validateGallerySave("t", "multi", { ...seed.state, ["k".repeat(5000)]: "y".repeat(20001) })!;
  assert.ok(msg.length < 400, `${msg.length}`);
});
