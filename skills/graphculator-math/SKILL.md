---
name: graphculator-math
description: Use the graphculator MCP math tools (symbolic_parse, symbolic_simplify, symbolic_differentiate, symbolic_integrate, symbolic_solve, symbolic_evaluate, linalg_solve, tensor_pipeline, stats_summary) for exact algebra, calculus, linear systems and descriptive statistics instead of computing by hand.
---

# graphculator math tools

Exact computer-algebra results beat mental math. These tools are stateless and
deterministic; chain them by passing the returned `text` forward.

## Symbolic tools

All take `expression` (string). Those with a `variable` default it to `x`.
Each returns JSON with `text` (re-parseable) and `latex` (for display).

| Tool | Extra args | Returns |
|------|-----------|---------|
| `symbolic_parse` | none | `text`, `latex`, `freeVariables` |
| `symbolic_simplify` | none | `text`, `latex` |
| `symbolic_differentiate` | `variable?` | `text`, `latex` |
| `symbolic_integrate` | `variable?`, `lower?`, `upper?` | indefinite: `text`, `latex`; definite (both bounds): `{ value }` |
| `symbolic_solve` | `variable?` | `{ solutions: [{text, latex}, ...] }` |
| `symbolic_evaluate` | `variables` (name -> number) | `{ value }` |

Tips:

- `symbolic_solve` accepts `lhs = rhs` or a bare expression meaning `= 0`.
  Only polynomials up to degree 6 with numeric coefficients; anything else
  (symbolic coefficients, `sin(x) = 0`) is an error. Say so rather than guessing.
- Multi-variable work: set `variable` explicitly, and give every other symbol a
  value in `symbolic_evaluate`.
- Use `freeVariables` from `symbolic_parse` to know which values to supply.
- Verify a solution by feeding it back through `symbolic_evaluate`. A symbol
  with no supplied value makes it return `{ "value": null }` rather than an
  error, so check for `null`.

## Numeric tools

- `linalg_solve` `{ a: number[][], b: number[] }` solves `A x = b` (square `a`,
  LU with partial pivoting) -> `{ x }`.
- `stats_summary` `{ values: number[] }` -> `count, mean, populationStd,
  sampleStd, min, max, median`.
- `tensor_pipeline` `{ data: number[][], ops: [{ op, axis?, scalar?, shape? }] }`
  runs up to 16 named ops in order and returns `{ shape, result }`.
  Ops: sum, mean, min, max (optional `axis`), abs, exp, log, sqrt, neg,
  transpose, reshape (needs `shape`), addScalar and mulScalar (need `scalar`).
  There is no way to run custom code; an unknown op is an error.

Details and patterns: `references/patterns.md`.
