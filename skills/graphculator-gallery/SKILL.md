---
name: graphculator-gallery
description: Browse and read saved graphculator sessions (graphs, notebooks, geometry, 3D surfaces, ODEs, regression, statistics, systems, complex plots) with gallery_list and gallery_get, and save new ones with gallery_save when the server has writes enabled.
---

# graphculator Gallery

The Gallery holds saved sessions: user-saved documents plus built-in curated
seeds (ids start with `seed-`, `readOnly: true`, cannot be deleted).

## Reading

1. `gallery_list` (no arguments) -> array of
   `{ id, title, kind, createdAt, readOnly? }`, newest first (ties ordered by
   id), at most 50 entries. Optional `limit` (1-200, default 50) and `cursor`
   page through longer lists: when more entries remain, the result has a second
   text block saying `More entries remain (N total). Call gallery_list again
   with cursor "50".` (also in `_meta.nextCursor`); pass that value as `cursor`
   with the same `limit`. The first block is always the JSON array. A malformed
   cursor returns `isError` with `Invalid cursor ...`. Today the default cap
   does not change what you see unless the gallery holds more than 50 entries.
2. `gallery_get` `{ "id": "<id from the list>" }` -> the full saved state JSON,
   the same data the app hydrates its panel from.

`kind` is one of: `multi`, `notebook`, `geometry`, `surface-3d`, `ode`,
`ode-system`, `regression`, `statistics`, `systems`, `complex`. The state shape
depends on the kind; see `references/states.md`.

Unknown or deleted ids return `isError` with `Unknown or deleted saved graph.`
-- re-list and pick a valid id.

## Writing (optional)

`gallery_save` exists only when the operator set the write opt-in. Check
`tools/list` first; if it is missing, the server is read-only.

`gallery_save` `{ title, kind, state }` returns `{ id }`, plus `url` when the
server has `GRAPHCULATOR_PUBLIC_URL` configured (an absolute link that opens
the graph in the app; give it to the person). With no public URL configured
there is no `url` field: do not construct one yourself.

The server checks `state` against the same loader the app uses for that
`kind`, and rejects it without storing anything if it does not load. The error
names the field, for example:

- `Rejected, nothing saved: state.rows[0].color has the wrong type or value.`
- `Rejected, nothing saved: state.viewport is missing.`
- `Rejected, nothing saved: state.ops is missing.` (a `multi` state sent as `geometry`)

Limits: title up to 200 characters; state up to 256 KiB of JSON, strings up to
20,000 characters, arrays up to 5,000 items, objects up to 500 keys, nesting up
to 12 levels. Over-limit saves are rejected with a message naming the path.
Blank titles are saved as `Untitled`. The state is stored exactly as you send it.

Build the state by copying the shape of an existing session of that kind:

1. `gallery_list`, find a session of the kind you want.
2. `gallery_get` it, and use the result as a template.
3. Modify the template, then `gallery_save`.
4. Confirm with `gallery_get` on the returned id.

Validation catches malformed shapes, not meaning: a state that loads can still
hold an expression the app cannot plot.

## Limits

This server cannot create, edit or render a live graph; it only reads and
stores saved state. It also has no delete tool.
