/**
 * Server-side MCP endpoint (issue #40 item 1): mounts the 9 math tools of
 * @johnhenry/math-plus-mcp (registered via its `registerMathTools`; stateless -- symbolic_parse/simplify/
 * differentiate/integrate/solve/evaluate, linalg_solve, tensor_pipeline,
 * stats_summary) plus two read-only "graph-session" tools on top
 * (gallery_list/gallery_get), so an *external* agent gets the math
 * toolbox and can browse saved sessions without a browser -- WebMCP
 * (`useCellGraphTools`) requires being in the page; this doesn't.
 *
 * Read-only by design: `gallery_list`/`gallery_get` return the exact same
 * data as the Gallery UI's own `listSavedGraphs`/`getSavedGraph`
 * server functions (same auth posture -- currently none, matching the
 * issue's own note that this is gated at the Cloudflare Access/domain
 * layer, not the app). They call the lower-level, non-`createServerFn`
 * primitives (`getGalleryDb`/`listSavedGraphRecords`/
 * `mergeGallerySummaries`/`getSavedGraphRecordState`) instead of
 * `listSavedGraphs`/`getSavedGraph` directly, for a real reason found
 * empirically: `createServerFn`-wrapped functions read TanStack Start's
 * request-scoped `AsyncLocalStorage` context, which only exists while a
 * real request is flowing through the framework's own server pipeline --
 * calling them from a plain `node:test` process throws "No Start context
 * found in AsyncLocalStorage" even though the exact same call succeeds
 * inside a live server route handler. The lower-level primitives have no
 * such dependency (same precedent `saved-graphs.test.ts` already
 * established: it tests these primitives directly, never the wrapped
 * `createServerFn` exports).
 *
 * A write tool, `gallery_save` (issue #163 item 1), is gated OFF by
 * default behind `GRAPHCULATOR_ENABLE_MCP_WRITE=1` (the `llmtm` hub's
 * `LLMTM_HUB_ENABLE_*` convention -- a server-side write path this app
 * otherwise has no auth in front of beyond whatever gates the domain
 * itself) and only registered on the server when the env var is set, so
 * an agent probing `tools/list` on a default deployment never even sees
 * it exists. True CellGraph-level session tools (matching
 * `useCellGraphTools`'s live get/set/list contract) are NOT included
 * here -- that needs the app's reactive compute graph running
 * server-side with no DOM, a materially bigger project than block-level
 * gallery read/write; issue #163 item 2's own text calls for a
 * feasibility spike first, not a build (see
 * `cell-graph-headless-spike.test.ts`).
 *
 * A fresh `McpServer` is built per HTTP request (see
 * `src/routes/api.mcp.ts`), matching the MCP SDK's own documented
 * stateless-mode example (`examples/server/simpleStatelessStreamableHttp.js`):
 * `buildServer()`'s own doc comment already commits to "Stateless per
 * call (v1): no sessions, no notebook state, nothing to leak between
 * calls" for its own tools, so per-request server construction costs
 * nothing extra to keep consistent.
 */
import { readFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { registerMathTools } from "@johnhenry/math-plus-mcp";
import { err, ok } from "./mcp-result.ts";
import { buildReopenUrl } from "./gallery-links.ts";
import { GALLERY_SEEDS } from "./gallery-seeds.ts";
import { validateGallerySave } from "./gallery-state-validation.ts";
import {
  getGalleryDb,
  getSavedGraphRecordState,
  insertSavedGraphRecord,
  listSavedGraphRecords,
  mergeGallerySummaries,
  type SavedGraphKind,
  type SavedGraphState,
} from "./saved-graphs.ts";

const SAVED_GRAPH_KINDS: SavedGraphKind[] = [
  "multi",
  "notebook",
  "geometry",
  "surface-3d",
  "ode",
  "ode-system",
  "regression",
  "statistics",
  "systems",
  "complex",
];

export const SERVER_NAME = "graphculator";
export const DEFAULT_LIST_LIMIT = 50;
export const MAX_LIST_LIMIT = 200;

/** Version comes from package.json (found relative to this module, in src/lib or dist/server). */
function readPackageVersion(): string {
  let dir = new URL(".", import.meta.url);
  for (let i = 0; i < 6; i++) {
    try {
      const pkg = JSON.parse(readFileSync(new URL("package.json", dir), "utf8")) as { name?: string; version?: string };
      if (pkg.name === "graphculator" && typeof pkg.version === "string") return pkg.version;
    } catch {
      // keep walking up
    }
    dir = new URL("../", dir);
  }
  return "0.0.0";
}
export const SERVER_VERSION = readPackageVersion();

const MATH_TOOL_ANNOTATIONS = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const GALLERY_READ_ANNOTATIONS = MATH_TOOL_ANNOTATIONS;
const GALLERY_SAVE_ANNOTATIONS = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const;

/** `llmtm` hub's `LLMTM_HUB_ENABLE_*` convention: an explicit opt-in env var, default OFF. */
export function isMcpWriteEnabled(): boolean {
  return process.env.GRAPHCULATOR_ENABLE_MCP_WRITE === "1";
}

/** the 9 math tools plus the graph-session tools -- see this module's doc comment for what's read-only-by-design and what's deferred. */
export function buildGraphSessionServer(): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });
  // registerMathTools gets a view of the server whose registerTool adds honest annotations (all 9 are pure
  // functions of their input); an annotation the package sets itself wins. The package's own code is untouched.
  const mathView = new Proxy(server, {
    get(target, prop) {
      if (prop === "registerTool") {
        return (name: string, config: { annotations?: object }, cb: unknown) =>
          (target.registerTool as any)(name, { ...config, annotations: { ...MATH_TOOL_ANNOTATIONS, ...config.annotations } }, cb);
      }
      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  registerMathTools(mathView);

  server.registerTool(
    "gallery_list",
    {
      description:
        "List saved graph/notebook sessions in the Gallery (both user-saved documents and the built-in curated seeds), newest first (ties by id). Each entry has an id, title, kind, and createdAt -- use gallery_get with an id to read a session's full state. Optional paging: `limit` (1-200, default 50) and `cursor` (the nextCursor from a previous call). When more entries remain, a second text block gives the cursor to pass next.",
      inputSchema: {
        limit: z.number().int().min(1).max(MAX_LIST_LIMIT).optional(),
        cursor: z.string().optional(),
      },
      annotations: GALLERY_READ_ANNOTATIONS,
    },
    async ({ limit, cursor }) => {
      try {
        let offset = 0;
        if (cursor !== undefined) {
          if (!/^\d{1,9}$/.test(cursor)) throw new Error(`Invalid cursor "${cursor}": pass the nextCursor from a previous gallery_list call.`);
          offset = Number(cursor);
        }
        const pageSize = limit ?? DEFAULT_LIST_LIMIT;
        const db = await getGalleryDb();
        const all = mergeGallerySummaries(listSavedGraphRecords(db)).sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
        const page = all.slice(offset, offset + pageSize);
        const result = ok(page);
        const next = offset + pageSize;
        if (next < all.length) {
          return {
            ...result,
            content: [...result.content, { type: "text" as const, text: `More entries remain (${all.length} total). Call gallery_list again with cursor "${next}".` }],
            _meta: { nextCursor: String(next), total: all.length },
          };
        }
        return result;
      } catch (e) {
        return err(e);
      }
    },
  );

  server.registerTool(
    "gallery_get",
    {
      description: "Read a saved graph/notebook session's full state by id (from gallery_list). Returns the exact SavedGraphState JSON the panel itself would hydrate from.",
      inputSchema: { id: z.string() },
      annotations: GALLERY_READ_ANNOTATIONS,
    },
    async ({ id }) => {
      try {
        const seed = GALLERY_SEEDS.find((s) => s.id === id);
        if (seed) return ok(seed.state);
        const db = await getGalleryDb();
        const state = getSavedGraphRecordState(db, id);
        if (state === undefined) throw new Error("Unknown or deleted saved graph.");
        return ok(state);
      } catch (e) {
        return err(e);
      }
    },
  );

  if (isMcpWriteEnabled()) {
    server.registerTool(
      "gallery_save",
      {
        description:
          "Save a new graph/notebook session to the Gallery, returning its id. DISABLED by default -- only present when the server has GRAPHCULATOR_ENABLE_MCP_WRITE=1 set. `state` must be the exact SavedGraphState JSON shape for `kind` (the same shape gallery_get returns for an existing session of that kind); it is validated against the app's own loader for that kind and size-limited, and a rejected state is not stored. Returns { id } plus, when the server has GRAPHCULATOR_PUBLIC_URL configured, a `url` that opens the graph.",
        inputSchema: {
          title: z.string(),
          kind: z.enum(SAVED_GRAPH_KINDS as [SavedGraphKind, ...SavedGraphKind[]]),
          state: z.record(z.string(), z.unknown()),
        },
        annotations: GALLERY_SAVE_ANNOTATIONS,
      },
      async ({ title, kind, state }) => {
        try {
          const problem = validateGallerySave(title, kind, state);
          if (problem) throw new Error(`Rejected, nothing saved: ${problem}.`);
          const db = await getGalleryDb();
          const id = crypto.randomUUID();
          const saved = state as unknown as SavedGraphState;
          insertSavedGraphRecord(db, { id, title: title.trim() || "Untitled", kind, createdAt: Date.now(), state: saved });
          const url = buildReopenUrl(kind, saved);
          return ok(url === undefined ? { id } : { id, url });
        } catch (e) {
          return err(e);
        }
      },
    );
  }

  return server;
}
