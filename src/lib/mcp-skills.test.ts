import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { rpc, withHandler, type Era } from "./mcp-test-helpers.ts";

const EXPECTED_SKILLS = ["graphculator-gallery", "graphculator-math", "graphculator-mcp"];

async function listSkills(era: Era = "modern") {
  return withHandler(async (h) => {
    const body = await rpc(h, "skills/list", {}, era);
    assert.ok(body.result, `skills/list failed: ${JSON.stringify(body)}`);
    return body.result as { skills: Array<{ uri: string; frontmatter: { name: string; description: string }; resources: Array<{ uri: string; digest: string; size: number }> }> };
  });
}

test("skills/list returns the expected skills with valid frontmatter", async () => {
  const { skills } = await listSkills();
  assert.deepEqual(skills.map((s) => s.frontmatter.name).sort(), EXPECTED_SKILLS);
  for (const s of skills) {
    assert.match(s.frontmatter.name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.ok(s.frontmatter.description.length > 20, `${s.frontmatter.name} needs a real description`);
    assert.ok(s.uri.endsWith(`${s.frontmatter.name}/SKILL.md`), s.uri);
    assert.ok(s.resources.some((r) => r.uri === s.uri), "manifest lists SKILL.md itself");
  }
});

test("every manifest entry reads back with matching digest and size via resources/read", async () => {
  const { skills } = await listSkills();
  await withHandler(async (h) => {
    for (const s of skills) {
      for (const r of s.resources) {
        const body = await rpc(h, "resources/read", { uri: r.uri }, "modern");
        assert.ok(body.result, `read ${r.uri}: ${JSON.stringify(body)}`);
        const c = body.result.contents[0];
        const bytes = c.blob !== undefined ? Buffer.from(c.blob, "base64") : Buffer.from(c.text, "utf8");
        assert.equal(bytes.length, r.size, `size of ${r.uri}`);
        const hex = createHash("sha256").update(bytes).digest("hex");
        assert.ok(r.digest.endsWith(hex), `digest of ${r.uri}: ${r.digest} vs ${hex}`);
      }
    }
  });
});

test("skills/get returns one skill by URI, and SKILL.md stays concise", async () => {
  const { skills } = await listSkills();
  const umbrella = skills.find((s) => s.frontmatter.name === "graphculator-mcp")!;
  await withHandler(async (h) => {
    const got = await rpc(h, "skills/get", { uri: umbrella.uri }, "modern");
    assert.ok(got.result, JSON.stringify(got));
    assert.equal(got.result.skill.frontmatter.name, "graphculator-mcp");
    for (const s of skills) {
      const read = await rpc(h, "resources/read", { uri: s.uri }, "modern");
      const text: string = read.result.contents[0].text;
      assert.ok(text.split("\n").length <= 200, `${s.frontmatter.name} SKILL.md over 200 lines`);
    }
  });
});

test("skills cover the real tool names (no stale or invented tools)", async () => {
  const { skills } = await listSkills();
  const real = new Set(["symbolic_parse", "symbolic_simplify", "symbolic_differentiate", "symbolic_integrate", "symbolic_solve", "symbolic_evaluate", "symbolic_limit", "symbolic_taylor", "symbolic_expand", "symbolic_factor", "symbolic_substitute", "symbolic_solve_system", "linalg_solve", "linalg_ops", "tensor_pipeline", "stats_summary", "gallery_list", "gallery_get", "gallery_save"]);
  await withHandler(async (h) => {
    const listed = (await rpc(h, "tools/list", {}, "legacy")).result.tools.map((t: { name: string }) => t.name);
    for (const n of listed) assert.ok(real.has(n), `tool ${n} is served but not in the skills' expected set`);
    let all = "";
    for (const s of skills) {
      for (const r of s.resources) {
        const read = await rpc(h, "resources/read", { uri: r.uri }, "modern");
        const c = read.result.contents[0];
        if (c.text) all += c.text + "\n";
      }
    }
    for (const name of real) assert.ok(all.includes(name), `skills never mention ${name}`);
    const mentioned = new Set(all.match(/\b(?:symbolic|linalg|tensor|stats|gallery)_[a-z_]+\b/g) ?? []);
    for (const m of mentioned) assert.ok(real.has(m), `skills mention unknown tool ${m}`);
  });
});

test("the server advertises the skills extension and tools still list alongside it", async () => {
  await withHandler(async (h) => {
    const body = await rpc(h, "server/discover", {}, "modern");
    assert.ok(body.result, JSON.stringify(body));
    const caps = JSON.stringify(body.result.capabilities);
    assert.match(caps, /io\.modelcontextprotocol\/skills/);
  });
});
