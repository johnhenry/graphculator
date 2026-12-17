/**
 * HTTP entry for the MCP endpoint: `createMcpHandler` builds a fresh server
 * per request (the SDK's stateless pattern -- see mcp-server.ts) and serves
 * both the 2026-07-28 protocol and, through its stateless fallback, 2025-era
 * clients from the one factory.
 *
 * The Skills extension (SEP-2640, `io.modelcontextprotocol/skills`) serves the
 * guides in `skills/` at the repo root. The catalog is loaded once per process
 * and attached to every per-request server.
 */
import { createMcpHandler } from "@modelcontextprotocol/server";
import { SkillsExtension, type SkillCatalog } from "@modelcontextprotocol/server/ext/skills";
import { nodeSkillFiles } from "@modelcontextprotocol/server/ext/skills/node";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildGraphSessionServer } from "./mcp-server.ts";

const MARKER = join("graphculator-mcp", "SKILL.md");

/** `GRAPHCULATOR_SKILLS_DIR`, else the nearest `skills/` above the cwd or this module (works from src/ and from dist/server/). */
export function resolveSkillsDir(): string | undefined {
  const override = process.env.GRAPHCULATOR_SKILLS_DIR;
  if (override) return existsSync(join(override, MARKER)) ? resolve(override) : undefined;
  const starts = [process.cwd(), dirname(fileURLToPath(import.meta.url))];
  for (const start of starts) {
    let dir = resolve(start);
    for (;;) {
      if (existsSync(join(dir, "skills", MARKER))) return join(dir, "skills");
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return undefined;
}

let catalogPromise: Promise<SkillCatalog | undefined> | undefined;

function loadCatalog(): Promise<SkillCatalog | undefined> {
  catalogPromise ??= (async () => {
    const dir = resolveSkillsDir();
    if (!dir) {
      console.warn("[mcp] skills directory not found; serving tools without the skills extension");
      return undefined;
    }
    return SkillsExtension.load(nodeSkillFiles(dir), { strict: true, cacheHint: { ttlMs: 60_000, cacheScope: "public" } });
  })().catch((e) => {
    // Never let a skills problem take the tools down with it.
    console.warn("[mcp] failed to load skills:", e instanceof Error ? e.message : e);
    return undefined;
  });
  return catalogPromise;
}

export function createGraphMcpHandler() {
  return createMcpHandler(async () => {
    const server = buildGraphSessionServer();
    (await loadCatalog())?.attach(server);
    return server;
  });
}
