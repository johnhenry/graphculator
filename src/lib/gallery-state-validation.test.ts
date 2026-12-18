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
