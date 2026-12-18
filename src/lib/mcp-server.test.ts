import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// The gallery store must never touch the real data/saved-graphs.sqlite: point it at a throwaway dir before first use.
process.env.GRAPHCULATOR_DATA_DIR = mkdtempSync(join(tmpdir(), "graphculator-mcp-test-"));
import { callTool, callToolRaw, initializeInfo, listToolDefs, listTools, type Era } from "./mcp-test-helpers.ts";

/**
 * Drives the full HTTP round-trip the way an external MCP client would --
 * `createMcpHandler` with a real `Request`/`Response` pair, no mocking --
 * proving the wiring in src/routes/api.mcp.ts works, not just the tool
 * registrations in isolation. Every tool test runs in both protocol eras
 * (2025-era stateless fallback and 2026-07-28 envelope requests).
 */
const ERAS: Era[] = ["legacy", "modern"];

test("buildGraphSessionServer: tools/list includes all 9 @johnhenry/math-plus-mcp tools plus the 2 graph-session tools", () => {
  return listTools().then((names) => {
    for (const expected of [
      "symbolic_parse",
      "symbolic_simplify",
      "symbolic_differentiate",
      "symbolic_integrate",
      "symbolic_solve",
      "symbolic_evaluate",
      "linalg_solve",
      "tensor_pipeline",
      "stats_summary",
      "symbolic_limit",
      "symbolic_taylor",
      "symbolic_expand",
      "symbolic_factor",
      "symbolic_substitute",
      "symbolic_solve_system",
      "linalg_ops",
      "gallery_list",
      "gallery_get",
    ]) {
      assert.ok(names.includes(expected), `expected tools/list to include "${expected}", got: ${names.join(", ")}`);
    }
    assert.equal(names.length, 18, `expected exactly 18 tools, got ${names.length}: ${names.join(", ")}`);
  });
});

test("buildGraphSessionServer: symbolic_differentiate(x^3) over the real HTTP round-trip matches the hand-computed derivative 3*x^2", async () => {
  const { isError, text } = await callTool("symbolic_differentiate", { expression: "x^3", variable: "x" });
  assert.equal(isError, undefined);
  const parsed = JSON.parse(text) as { text: string };
  assert.equal(parsed.text, "3*x^2");
});

test("buildGraphSessionServer: gallery_get on the known seed-multi-1 gallery seed returns its exact hand-verified state (sin(x)/cos(x), no DB read needed -- seeds are checked first)", async () => {
  const { isError, text } = await callTool("gallery_get", { id: "seed-multi-1" });
  assert.equal(isError, undefined);
  const state = JSON.parse(text);
  assert.deepEqual(state, {
    v: 1,
    rows: [
      { source: "sin(x)", color: 0x2563eb, visible: true, params: {} },
      { source: "cos(x)", color: 0xdc2626, visible: true, params: {} },
    ],
    viewport: { xMin: -10, xMax: 10, yMin: -10, yMax: 10 },
    annotations: [],
    mode: "float",
  });
});

test("buildGraphSessionServer: gallery_get on an unknown id returns isError with the same message getSavedGraph itself throws", async () => {
  const { isError, text } = await callTool("gallery_get", { id: "definitely-not-a-real-id" });
  assert.equal(isError, true);
  assert.match(text, /Unknown or deleted saved graph\./);
});

test("buildGraphSessionServer: gallery_list returns an array that includes the known seed-multi-1 summary", async () => {
  const { isError, text } = await callTool("gallery_list", {});
  assert.equal(isError, undefined);
  const list = JSON.parse(text) as Array<{ id: string; title: string; kind: string }>;
  assert.ok(Array.isArray(list));
  const seed = list.find((g) => g.id === "seed-multi-1");
  assert.ok(seed, `expected seed-multi-1 in gallery_list's result: ${JSON.stringify(list)}`);
  assert.equal(seed!.title, "sin(x) and cos(x)");
  assert.equal(seed!.kind, "multi");
});

test("buildGraphSessionServer: gallery_save is absent from tools/list by default (GRAPHCULATOR_ENABLE_MCP_WRITE unset -- write path OFF by default)", async () => {
  assert.equal(process.env.GRAPHCULATOR_ENABLE_MCP_WRITE, undefined, "test isolation precondition -- another test left this set");
  const names = await listTools();
  assert.ok(!names.includes("gallery_save"), `expected gallery_save to be absent, got: ${names.join(", ")}`);
  assert.equal(names.length, 18);
});

test("buildGraphSessionServer: gallery_save appears and round-trips through gallery_get when GRAPHCULATOR_ENABLE_MCP_WRITE=1", async () => {
  process.env.GRAPHCULATOR_ENABLE_MCP_WRITE = "1";
  try {
    const names = await listTools();
    assert.ok(names.includes("gallery_save"), `expected gallery_save present, got: ${names.join(", ")}`);
    assert.equal(names.length, 19);

    const state = {
      v: 1,
      rows: [{ source: "x^2", color: 0x2563eb, visible: true, params: {} }],
      viewport: { xMin: -10, xMax: 10, yMin: -10, yMax: 10 },
      annotations: [],
      mode: "float",
    };
    const saved = await callTool("gallery_save", { title: "mcp write test", kind: "multi", state });
    assert.equal(saved.isError, undefined);
    const { id } = JSON.parse(saved.text) as { id: string };
    assert.ok(typeof id === "string" && id.length > 0);

    const fetched = await callTool("gallery_get", { id });
    assert.equal(fetched.isError, undefined);
    assert.deepEqual(JSON.parse(fetched.text), state);
  } finally {
    delete process.env.GRAPHCULATOR_ENABLE_MCP_WRITE;
  }
});

// ---- v2 migration parity ------------------------------------------------------

test("every tool is served identically in both protocol eras (tools/list names match)", async () => {
  const legacy = (await listTools("legacy")).sort();
  const modern = (await listTools("modern")).sort();
  assert.deepEqual(modern, legacy);
  assert.equal(modern.length, 18);
});

for (const era of ERAS) {
  test(`[${era}] symbolic_differentiate and gallery_get return the same payloads`, async () => {
    const d = await callTool("symbolic_differentiate", { expression: "x^3", variable: "x" }, era);
    assert.equal(d.isError, undefined);
    assert.equal((JSON.parse(d.text) as { text: string }).text, "3*x^2");
    const g = await callTool("gallery_get", { id: "definitely-not-a-real-id" }, era);
    assert.equal(g.isError, true);
    assert.match(g.text, /Unknown or deleted saved graph\./);
  });
}

test("tool schemas and descriptions are unchanged from the SDK 1.x server (fixture captured before the migration)", async () => {
  const { readFileSync } = await import("node:fs");
  const { rpc, withHandler } = await import("./mcp-test-helpers.ts");
  assert.equal(process.env.GRAPHCULATOR_ENABLE_MCP_WRITE, undefined, "test isolation precondition");
  {
    const norm = (t: any) => ({ name: t.name, description: t.description, inputSchema: stripSchema(t.inputSchema) });
    const stripSchema = (s: any): any => {
      if (Array.isArray(s)) return s.map(stripSchema);
      if (s && typeof s === "object") {
        const out: any = {};
        for (const [k, v] of Object.entries(s)) {
          // Zod 4's JSON Schema output adds `propertyNames: {type: "string"}` to records and the safe-integer
          // bounds to `.int()`; both are equivalent to what the 1.x server accepted in practice.
          if (k === "$schema" || k === "additionalProperties" || k === "propertyNames") continue;
          if ((k === "minimum" && v === -9007199254740991) || (k === "maximum" && v === 9007199254740991)) continue;
          out[k] = stripSchema(v);
        }
        return out;
      }
      return s;
    };
    const expected = (JSON.parse(readFileSync(new URL("./mcp-tools-v1.fixture.json", import.meta.url), "utf8")) as any[]).map(norm);
    const actual = await withHandler(async (h) => {
      const body = await rpc(h, "tools/list", {}, "legacy");
      return (body.result.tools as any[]).map(norm).sort((a, b) => a.name.localeCompare(b.name));
    });
    assert.deepEqual(actual, expected);
  }
});

test("math tools: a representative call of each of the 9 original tools matches hand-computed results", async () => {
  const j = async (name: string, args: unknown) => JSON.parse((await callTool(name, args)).text);
  assert.deepEqual((await j("symbolic_parse", { expression: "x^2 + y" })).freeVariables.sort(), ["x", "y"]);
  assert.equal((await j("symbolic_simplify", { expression: "x + x" })).text, "2*x");
  assert.equal((await j("symbolic_integrate", { expression: "2*x", variable: "x", lower: 0, upper: 3 })).value, 9);
  const solved = await j("symbolic_solve", { expression: "x^2 = 4" });
  assert.deepEqual(solved.solutions.map((s: { text: string }) => s.text).sort(), ["-2", "2"]);
  assert.equal((await j("symbolic_evaluate", { expression: "x^2+y", variables: { x: 3, y: 1 } })).value, 10);
  assert.deepEqual((await j("linalg_solve", { a: [[2, 0], [0, 4]], b: [2, 8] })).x, [1, 2]);
  const pipe = await j("tensor_pipeline", { data: [[1, 2], [3, 4]], ops: [{ op: "sum" }] });
  assert.equal(pipe.result, 10);
  const stats = await j("stats_summary", { values: [1, 2, 3, 4] });
  assert.equal(stats.mean, 2.5);
  assert.equal(stats.median, 2.5);
  const bad = await callTool("symbolic_integrate", { expression: "x", lower: 1 });
  assert.equal(bad.isError, true);
  assert.match(bad.text, /provide both lower and upper/);
});

test("each buildGraphSessionServer() call registers the math tools exactly once (no duplicate registration)", async () => {
  const { buildGraphSessionServer } = await import("./mcp-server.ts");
  // registerMathTools throws if it runs twice on one server, so building repeatedly must keep succeeding.
  for (let i = 0; i < 3; i++) buildGraphSessionServer();
  const names = await listTools();
  assert.equal(new Set(names).size, names.length, `duplicate tool names: ${names.join(", ")}`);
  assert.equal(names.filter((n) => n === "symbolic_parse").length, 1);
});

test("the skills catalog lists only graphculator's own skills (the math package's skills are not surfaced)", async () => {
  const { rpc, withHandler } = await import("./mcp-test-helpers.ts");
  for (const era of ERAS) {
    const names = await withHandler(async (h) => {
      const body = await rpc(h, "skills/list", {}, era);
      return (body.result.skills as Array<{ frontmatter: { name: string } }>).map((s) => s.frontmatter.name).sort();
    });
    assert.deepEqual(names, ["graphculator-gallery", "graphculator-math", "graphculator-mcp"]);
  }
});

// ---- gallery hardening ----------------------------------------------------------

const VALID_MULTI = {
  v: 1,
  rows: [{ source: "x^2", color: 0x2563eb, visible: true, params: {} }],
  viewport: { xMin: -10, xMax: 10, yMin: -10, yMax: 10 },
  annotations: [],
  mode: "float",
};

async function withWrite<T>(fn: () => Promise<T>, env: Record<string, string> = {}): Promise<T> {
  process.env.GRAPHCULATOR_ENABLE_MCP_WRITE = "1";
  for (const [k, v] of Object.entries(env)) process.env[k] = v;
  try {
    return await fn();
  } finally {
    delete process.env.GRAPHCULATOR_ENABLE_MCP_WRITE;
    for (const k of Object.keys(env)) delete process.env[k];
  }
}

async function listIds(): Promise<string[]> {
  return (JSON.parse((await callTool("gallery_list", { limit: 200 })).text) as Array<{ id: string }>).map((e) => e.id);
}

test("gallery_save rejects a state that does not match its kind, names the field path, and stores nothing", () =>
  withWrite(async () => {
    const before = await listIds();
    const bad = { ...VALID_MULTI, rows: [VALID_MULTI.rows[0], { source: "y", color: "red", visible: true, params: {} }] };
    const r = await callTool("gallery_save", { title: "bad", kind: "multi", state: bad });
    assert.equal(r.isError, true);
    assert.match(r.text, /nothing saved/);
    assert.match(r.text, /state\.rows\[1\]\.color/);
    const missing = await callTool("gallery_save", { title: "bad", kind: "multi", state: { v: 1, rows: [] } });
    assert.equal(missing.isError, true);
    assert.match(missing.text, /state\.viewport is missing/);
    const wrongKind = await callTool("gallery_save", { title: "bad", kind: "geometry", state: VALID_MULTI });
    assert.equal(wrongKind.isError, true);
    assert.match(wrongKind.text, /state\.ops is missing/);
    assert.deepEqual(await listIds(), before);
  }));

test("gallery_save rejects oversized state, long strings, huge arrays and long titles", () =>
  withWrite(async () => {
    const before = await listIds();
    const longString = await callTool("gallery_save", { title: "x", kind: "multi", state: { ...VALID_MULTI, rows: [{ ...VALID_MULTI.rows[0], source: "x".repeat(20_001) }] } });
    assert.equal(longString.isError, true);
    assert.match(longString.text, /state\.rows\[0\]\.source is a string of 20001 characters/);
    const manyRows = Array.from({ length: 5_001 }, () => VALID_MULTI.rows[0]);
    const bigArray = await callTool("gallery_save", { title: "x", kind: "multi", state: { ...VALID_MULTI, rows: manyRows } });
    assert.equal(bigArray.isError, true);
    assert.match(bigArray.text, /(5001 items|bytes)/);
    const rows = Array.from({ length: 4_000 }, () => ({ ...VALID_MULTI.rows[0], source: "x".repeat(200) }));
    const bigBytes = await callTool("gallery_save", { title: "x", kind: "multi", state: { ...VALID_MULTI, rows } });
    assert.equal(bigBytes.isError, true);
    assert.match(bigBytes.text, /state is \d+ bytes \(max 262144\)/);
    const longTitle = await callTool("gallery_save", { title: "t".repeat(201), kind: "multi", state: VALID_MULTI });
    assert.equal(longTitle.isError, true);
    assert.match(longTitle.text, /title is 201 characters/);
    assert.deepEqual(await listIds(), before);
  }));

test("gallery_save accepts every built-in seed state for its kind, stored unchanged", () =>
  withWrite(async () => {
    const { GALLERY_SEEDS } = await import("./gallery-seeds.ts");
    for (const seed of GALLERY_SEEDS) {
      const saved = await callTool("gallery_save", { title: `copy of ${seed.id}`, kind: seed.kind, state: seed.state });
      assert.equal(saved.isError, undefined, `${seed.id}: ${saved.text}`);
      const { id } = JSON.parse(saved.text) as { id: string };
      assert.equal((await callTool("gallery_get", { id })).text, JSON.stringify(seed.state, null, 2), seed.id);
    }
  }));

test("gallery_save returns no url when GRAPHCULATOR_PUBLIC_URL is unset, and a reopen url when it is set", async () => {
  const unset = await withWrite(() => callTool("gallery_save", { title: "u", kind: "multi", state: VALID_MULTI }));
  assert.deepEqual(Object.keys(JSON.parse(unset.text)), ["id"]);
  const set = await withWrite(() => callTool("gallery_save", { title: "u", kind: "multi", state: VALID_MULTI }), { GRAPHCULATOR_PUBLIC_URL: "https://graphs.example.test/" });
  const { id, url } = JSON.parse(set.text) as { id: string; url: string };
  assert.ok(id);
  const { encodeMultiGraphState, decodeMultiGraphState } = await import("./multi-graph-state.ts");
  assert.equal(url, `https://graphs.example.test/graphing#${encodeMultiGraphState(VALID_MULTI as any)}`);
  assert.deepEqual(decodeMultiGraphState(url.slice(url.indexOf("#") + 1)), VALID_MULTI);
  const bogus = await withWrite(() => callTool("gallery_save", { title: "u", kind: "multi", state: VALID_MULTI }), { GRAPHCULATOR_PUBLIC_URL: "javascript:alert(1)" });
  assert.deepEqual(Object.keys(JSON.parse(bogus.text)), ["id"]);
});

test("server identity is graphculator with the package.json version", async () => {
  const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string };
  assert.deepEqual(await initializeInfo(), { name: "graphculator", version: pkg.version });
});

test("gallery_list: no arguments returns the same array as before; limit/cursor page it in a stable order", () =>
  withWrite(async () => {
    for (let i = 0; i < 3; i++) await callTool("gallery_save", { title: `page ${i}`, kind: "multi", state: VALID_MULTI });
    const full = JSON.parse((await callTool("gallery_list", {})).text) as Array<{ id: string; createdAt: number }>;
    assert.ok(full.length >= 13);
    assert.deepEqual(full.map((e) => e.createdAt), [...full.map((e) => e.createdAt)].sort((a, b) => b - a));
    const first = await callToolRaw("gallery_list", { limit: 5 });
    assert.deepEqual(JSON.parse(first.content[0].text), full.slice(0, 5));
    assert.equal(first._meta.nextCursor, "5");
    assert.match(first.content[1].text, /cursor "5"/);
    const second = await callToolRaw("gallery_list", { limit: 5, cursor: "5" });
    assert.deepEqual(JSON.parse(second.content[0].text), full.slice(5, 10));
    const last = await callToolRaw("gallery_list", { limit: 200, cursor: "10" });
    assert.deepEqual(JSON.parse(last.content[0].text), full.slice(10));
    assert.equal(last.content.length, 1);
    assert.equal(last._meta, undefined);
    assert.equal((await callTool("gallery_list", { limit: 0 })).isError, true);
    assert.equal((await callTool("gallery_list", { limit: 201 })).isError, true);
    const badCursor = await callTool("gallery_list", { cursor: "abc" });
    assert.equal(badCursor.isError, true);
    assert.match(badCursor.text, /Invalid cursor/);
  }));

test("tool annotations: gallery reads and all 16 math tools are read-only+idempotent; gallery_save creates a row", async () => {
  const find = (defs: any[], n: string) => defs.find((d) => d.name === n).annotations;
  const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
  const defs = await listToolDefs();
  assert.equal(defs.length, 18);
  // every tool in the default list (no exceptions) carries the read-only annotations, whoever supplies them
  for (const d of defs) assert.deepEqual(d.annotations, readOnly, d.name);
  for (const n of ["symbolic_limit", "symbolic_taylor", "symbolic_expand", "symbolic_factor", "symbolic_substitute", "symbolic_solve_system", "linalg_ops"]) {
    assert.deepEqual(find(defs, n), readOnly, n);
  }
  const withSave = await withWrite(() => listToolDefs());
  assert.deepEqual(find(withSave, "gallery_save"), { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false });
});

test("the gallery tests never touched the real data/ directory", () => {
  assert.notEqual(process.env.GRAPHCULATOR_DATA_DIR, join(process.cwd(), "data"));
});
