Formerly named mallory (renamed graphculator on 2026-12-05).

# graphculator

An interactive graphing calculator built on [@johnhenry/math](https://github.com/johnhenry/math)
(the [`@johnhenry/math`](https://www.npmjs.com/package/@johnhenry/math) npm package): a reactive
`CellGraph` core drives sampling/differentiation/integration through `Symbolic`, rendered via
Canvas2D (curves, inequality shading, area-under-curve) and Three.js (3D surfaces). Also includes
a natural-language query layer, a linear system-of-equations solver, and MP4/GIF export.

## A note on "graph"

Two unrelated concepts still share this name, now that the app itself is
just "graphculator" — worth knowing before it trips you up:

| Name | Meaning |
|---|---|
| `Graph<T>` in [@johnhenry/math](https://github.com/johnhenry/math) | *graph theory* — bfs/dfs/dijkstra/MST/topological sort |
| `CellGraph` (imported from `@johnhenry/math`, promoted from this app's own `src/lib/cell-graph.ts`) | *reactive dependency graph* — graphculator's reactive core |

If you're reading across the family and see "graph" in an import or a type
name, check which of the two it means before assuming.

## Development

```bash
npm install
npm run dev
```

See **[docs/COOKBOOK.md](docs/COOKBOOK.md)** for runnable examples of the
reusable pieces in `src/lib/` (`CellGraph`, the sampler layer, the graph-
theory/matrix/NL-query/interval-arithmetic bridges) -- every example there
is executed in CI (`src/lib/cookbook.test.ts`), so it can't silently drift
out of date with the code.

## Logo

The logo is a placeholder "G", kept in one file: `public/brand/logo.svg`. To swap
it, replace that SVG (keep the first `<rect>` as the solid background fill) and run

```bash
npm run brand:icons
```

which regenerates `public/favicon.svg`, `favicon.ico`, `apple-touch-icon.png`,
`icon-192.png`, `icon-512.png` and `icon-maskable-512.png`. Commit the outputs.

## MCP server and skills

`/api/mcp` is an MCP server (`@modelcontextprotocol/server` 2.x, served with
`createMcpHandler`; 2026-07-28 protocol plus a stateless fallback for 2025-era
clients). It identifies itself as `graphculator` (version from `package.json`)
and exposes 16 math tools (from `@johnhenry/math-plus-mcp`) and the Gallery tools (`gallery_save` only when
`GRAPHCULATOR_ENABLE_MCP_WRITE=1`; leave it unset unless you need writes).

- `gallery_list` takes optional `limit` (1-200, default 50) and `cursor`; the
  default cap means a gallery of more than 50 entries is returned in pages.
- `gallery_save` validates `state` against the app's own loader for its `kind`
  and rejects malformed or oversized states (256 KiB) with an error naming the
  field; nothing is stored. When `GRAPHCULATOR_PUBLIC_URL` (e.g.
  `https://graphs.example.org`) is set, its result includes a `url` that opens
  the graph; when unset, no `url` is returned.
- Tools carry honest annotations: both gallery reads and all 16 math tools are
  read-only and idempotent (the math package annotates its own tools; nothing wraps them here); `gallery_save` is not read-only (it creates a row),
  not destructive, not idempotent.
- `GRAPHCULATOR_DATA_DIR` (default `./data`) is where `saved-graphs.sqlite`
  lives; tests point it at a temp directory.

It also serves agent skills through the MCP Skills extension (SEP-2640,
`io.modelcontextprotocol/skills`). The skills live in `skills/<name>/SKILL.md`
(plus `references/`) and are read from disk once at startup, so they must ship
with the deployment and a change needs a restart. Override the location with
`GRAPHCULATOR_SKILLS_DIR`. Skills: `graphculator-mcp` (start here),
`graphculator-math`, `graphculator-gallery`. Keep tool names in them in sync
with the tools; `src/lib/mcp-skills.test.ts` fails on unknown tool names.

## Deployment

Deployed at `graphculator.johnhenry.me` via Nixpacks. Push to `main`
to trigger a build; see `nixpacks.toml` and `Procfile`.

### Persistent storage

The shared gallery and the `/s/:id` short links live in one SQLite file,
`saved-graphs.sqlite`, in the directory named by `GRAPHCULATOR_DATA_DIR`
(default `./data`, which is `/app/data` in the deployed container). A container's
own filesystem is replaced on every deploy, so **without a mount both are lost
each time the app is redeployed**. On Dokku, for an app called `<app>`:

```bash
# 1. Make the host directory.
dokku storage:ensure-directory <app>

# 2. Keep what is there now. Do this BEFORE the next deploy or restart: the
#    current file exists only inside the running container.
docker cp <running web container>:/app/data/. /var/lib/dokku/data/storage/<app>/

# 3. Mount it and point the app at it.
dokku storage:mount <app> /var/lib/dokku/data/storage/<app>:/data
dokku config:set --no-restart <app> GRAPHCULATOR_DATA_DIR=/data
dokku ps:rebuild <app>
```

To check it, publish a gallery entry and create a short link, run
`dokku ps:rebuild <app>` again, and confirm that both still open. Then remove the
"cleared whenever the app is redeployed" wording from `src/routes/_app/gallery.tsx`.

Back up with `npm run backup:data -- <directory>`, which writes a consistent,
timestamped copy of the database while the app is running. It never overwrites or
deletes anything, so prune old copies yourself. Nightly, from the host's crontab:

```bash
0 3 * * * dokku run <app> npm run backup:data -- /data/backups
```

A copy on the same disk does not protect against losing that disk; copy
`backups/` elsewhere as well.
