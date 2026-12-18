---
name: graphculator-mcp
description: How to use the graphculator MCP server (the app's /api/mcp endpoint, formerly named mallory) well. Start here to learn which of its 18 tools to call, in what order, and how to recover from errors. Covers exact symbolic math, numeric linear algebra and statistics, and read access to saved graphs.
---

# Using the graphculator MCP server

graphculator is an interactive graphing calculator. Its MCP endpoint gives an
agent two things without a browser:

1. **Exact math tools** (16, stateless): a computer algebra system and small
   numeric helpers. Use them instead of doing algebra, calculus or linear
   algebra "in your head" -- results are re-parseable. Most are exact; limits,
   Taylor coefficients and some factorings are numeric (see `graphculator-math`).
2. **Gallery access** (2 read tools, plus 1 optional write tool): browse and
   read saved graph / notebook sessions.

Everything is **stateless**: no session, no notebook state, nothing carried
between calls. Each call must include everything it needs.

## When to use it

- You need a derivative, integral, simplification or equation solution that
  must be right: use the `symbolic_*` tools. See the `graphculator-math` skill.
- You need to solve `A x = b`, take a determinant, rank, inverse or product,
  or summarize a list of numbers: `linalg_solve`, `linalg_ops`, `stats_summary`.
- The user refers to a graph, notebook or example saved in graphculator:
  use the Gallery tools. See the `graphculator-gallery` skill.
- You do NOT need this server for plain arithmetic, or for anything that needs
  a live browser view (plotting, dragging points). Those only exist in the app UI.

## Tool map

| Goal | Tool |
|------|------|
| Validate / normalize an expression, find its variables | `symbolic_parse` |
| Simplify | `symbolic_simplify` |
| Derivative | `symbolic_differentiate` |
| Indefinite or definite integral | `symbolic_integrate` |
| Solve an equation | `symbolic_solve` |
| Plug in numbers | `symbolic_evaluate` |
| Limit (numeric, approximate) | `symbolic_limit` |
| Taylor polynomial (order 0-10) | `symbolic_taylor` |
| Expand products / factor a polynomial | `symbolic_expand`, `symbolic_factor` |
| Replace a variable by an expression | `symbolic_substitute` |
| Linear equations written as text | `symbolic_solve_system` |
| Linear system `A x = b` (errors if singular) | `linalg_solve` |
| det / rank / inverse / matrix product | `linalg_ops` |
| Matrix reductions / elementwise ops | `tensor_pipeline` |
| Count, mean, std, min, max, median | `stats_summary` |
| List saved sessions | `gallery_list` |
| Read one session | `gallery_get` |
| Save a session (only if enabled) | `gallery_save` |

`gallery_save` is absent from `tools/list` unless the operator turned writes on.
If it is not listed, the server is read-only; do not look for a workaround.

## Standard workflow

1. `symbolic_parse` any expression you are unsure about. It returns `text`,
   `latex` and `freeVariables`. A parse error here is cheap and tells you
   exactly what is wrong.
2. Run the operation (`symbolic_differentiate`, `symbolic_solve`, ...).
3. Feed the returned `text` (not `latex`) into the next tool. `text` is
   guaranteed to be re-parseable by these same tools.
4. Check numerically with `symbolic_evaluate` when the answer matters.

## Expression syntax

Write `x^2 + sin(x)*3`: `^` for powers, `*` explicit for multiplication,
function-call syntax for functions. Use `symbolic_parse` to see how the server
read your input. Expressions go through a closed parser, never `eval`, so
arbitrary code or unknown syntax is rejected with an error.

## Errors

Tool failures come back as a normal result with `isError: true` and text
`Error: <message>`. They are not protocol errors. Read the message, fix the
input and call again. Common ones are in `references/errors.md`.

## Gotchas

- Results are JSON text inside `content[0].text`; parse it.
- Numeric tools cap inputs at 1,000,000 elements; `tensor_pipeline` allows at
  most 16 steps.
- Indefinite integrals omit `+C`.
- `symbolic_solve` handles polynomial equations up to degree 6.
- `symbolic_limit`, `symbolic_taylor`, `symbolic_expand`, `symbolic_factor`,
  `symbolic_substitute`, `symbolic_solve_system` and `linalg_ops` run in a
  worker thread with a 5 second limit; limits and Taylor coefficients can be
  approximate and a limit of `null` means "no finite value found".
- `linalg_solve` returns `{ x, residualNorm }` and errors on non-square or
  singular input.
- `variable` defaults to `x` everywhere; pass it when you use another symbol.

## More

- `references/example-sessions.md` -- worked call sequences.
- `references/errors.md` -- error messages and what to do.
