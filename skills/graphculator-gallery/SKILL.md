---
name: graphculator-gallery
description: Browse and read saved graphculator sessions (graphs, notebooks, geometry, 3D surfaces, ODEs, regression, statistics, systems, complex plots) with gallery_list and gallery_get, and save new ones with gallery_save when the server has writes enabled.
---

# graphculator Gallery

The Gallery holds saved sessions: user-saved documents plus built-in curated
seeds (ids start with `seed-`, `readOnly: true`, cannot be deleted).

## Reading

1. `gallery_list` (no arguments) -> array of
   `{ id, title, kind, createdAt, readOnly? }`, newest first.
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

`gallery_save` `{ title, kind, state }` returns `{ id }`. The server stores
`state` as given and does not validate its shape against `kind`, so build it
by copying the shape of an existing session of that kind:

1. `gallery_list`, find a session of the kind you want.
2. `gallery_get` it, and use the result as a template.
3. Modify the template, then `gallery_save`.
4. Confirm with `gallery_get` on the returned id.

A malformed state is saved but will fail or look wrong when opened in the app,
so always start from a real template. Blank titles are saved as `Untitled`.

## Limits

This server cannot create, edit or render a live graph; it only reads and
stores saved state. It also has no delete tool.
