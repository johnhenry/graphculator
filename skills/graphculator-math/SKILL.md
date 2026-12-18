---
name: graphculator-math
description: Use the graphculator MCP math tools (symbolic_parse, symbolic_simplify, symbolic_differentiate, symbolic_integrate, symbolic_solve, symbolic_evaluate, symbolic_limit, symbolic_taylor, symbolic_expand, symbolic_factor, symbolic_substitute, symbolic_solve_system, linalg_solve, linalg_ops, tensor_pipeline, stats_summary) for exact algebra, calculus, linear systems and descriptive statistics instead of computing by hand.
---

# graphculator math tools

Exact computer-algebra results beat mental math. These tools are stateless and
deterministic; chain them by passing the returned `text` forward.

## Symbolic tools

All but `symbolic_solve_system` take `expression` (string). Those with a `variable` default it to `x`.
Each returns JSON with `text` (re-parseable) and `latex` (for display).

| Tool | Extra args | Returns |
|------|-----------|---------|
| `symbolic_parse` | none | `text`, `latex`, `freeVariables` |
| `symbolic_simplify` | none | `text`, `latex` |
| `symbolic_differentiate` | `variable?` | `text`, `latex` |
| `symbolic_integrate` | `variable?`, `lower?`, `upper?` | indefinite: `text`, `latex`; definite (both bounds): `{ value }` |
| `symbolic_solve` | `variable?` | `{ solutions: [{text, latex}, ...] }` |
| `symbolic_evaluate` | `variables` (name -> number) | `{ value }` |
| `symbolic_limit` | `variable?`, `point` (number, `"inf"` or `"-inf"`), `direction?` (`"both"` default, `"left"`, `"right"`) | `{ value }` (number or `null`) |
| `symbolic_taylor` | `variable?`, `center?` (default 0), `order?` (integer 0-10, default 4) | `text`, `latex` |
| `symbolic_expand` | none | `text`, `latex` |
| `symbolic_factor` | `variable?` | `text`, `latex` |
| `symbolic_substitute` | `variable?`, `replacement` (expression string) | `text`, `latex` |
| `symbolic_solve_system` | `equations` (strings), `variables` (names); no `expression` | `{ solution: { name: number } }` |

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

### The newer symbolic tools

Each example below was run against this server.

- `symbolic_limit` `{ "expression": "sin(x)/x", "point": 0 }` -> `{ "value": 1 }`;
  `{ "expression": "(2*x+1)/(x-3)", "point": "inf" }` -> `{ "value": 2 }`.
  When the two sides disagree, `direction: "both"` is an error that names
  both (`abs(x)/x` at 0: `the one-sided limits differ (left = -1, right = 1)`);
  ask again with `direction: "right"` (-> `1`).
- `symbolic_taylor` `{ "expression": "exp(x)" }` -> `1 + x + x^2/2 + x^3/6 + x^4/24`.
  `{ "expression": "ln(x)", "center": 1, "order": 3 }` ->
  `x - 1 - (x - 1)^2/2 + (x - 1)^3/3`. A kink at the center (`abs(x)` about 0)
  is an error, not a polynomial.
- `symbolic_expand` `(x+1)^2*(x-1)` -> `x^3 + x^2 - x - 1`;
  `symbolic_factor` `x^3-6*x^2+11*x-6` -> `(x - 1)*(x - 2)*(x - 3)`. Factoring
  an irreducible polynomial returns it unchanged (`x^2+1` -> `1 + x^2`): that
  means "not factored", not proof of irreducibility.
- `symbolic_substitute` `{ "expression": "x^2+y", "variable": "x", "replacement": "y+1" }`
  -> `(y + 1)^2 + y` (it does not expand; chain `symbolic_expand`).
- `symbolic_solve_system` `{ "equations": ["2*x + y = 5", "x - y = 1"], "variables": ["x", "y"] }`
  -> `{ "solution": { "x": 2, "y": 1 } }`. Linear systems only, one equation
  per variable; a singular or nonlinear system is an error.

Caveats for these six (they run in a worker thread with a 5 second limit, and
inputs are size-checked first):

- **Limits and series can be approximate.** Limits are computed numerically:
  one-sided values come back slightly off (`(x^2-1)/(x-1)` at 1 from the left
  gives `1.9999990000221217`; `sqrt(x)` from the right at 0 gives `0.001`),
  so round before quoting. Taylor coefficients that are not simple fractions
  print as decimals (`sqrt(1+x)` ends in `- 0.0390625*x^4`); do not present
  those as exact. `symbolic_factor` can also print decimal roots
  (`6*x^2+5*x+1` -> `6*((x + 0.3333333333333333)*(x + 0.5))`).
- **`value: null` from `symbolic_limit` means "no finite value found"**
  (`1/x^2` at 0 is `null`, and so is `x*sin(1/x)` at 0 whose true limit is 0).
  Never quote it as 0 or as proof of divergence. `cos(1/x)` at 0 is `null`
  too (it oscillates; there is no refusal).
- **A divergent limit can look finite.** `1/x` from the right at 0 gives
  `1000000` and `ln(x)` from the right at 0 gives `-13.815510557964274`: the
  engine samples near the point, so a large or oddly specific number may mean
  "diverges". Check with `symbolic_evaluate` at a closer point before quoting.
- **`symbolic_factor` misses factorings.** It handles a common factor, rational
  roots and a final quadratic; `x^4+4` (= `(x^2-2*x+2)*(x^2+2*x+2)`) comes back
  as `4 + x^4`, and so does `x^4+x^2+1`. Unfactored output is not proof that
  no factoring exists.
- Size limits give errors you can act on, e.g. `symbolic_expand` of
  `(a+b+c+d+f+g)^8` is refused (about 1.3e+3 terms, over the 300 limit: expand
  in smaller pieces), and `sin(x)*exp(x)/(1+x)` at order 6 is refused with
  "this expression only supports orders up to 5". A computation that runs
  past 5 seconds is stopped with an error.

## Numeric tools

- `linalg_solve` `{ a: number[][], b: number[] }` solves `A x = b` (square `a`,
  LU with partial pivoting, in 64-bit floats) -> `{ x, residualNorm }`
  (`residualNorm` is the 2-norm of `A x - b`; near 0 means `x` satisfies the
  system). It now **validates**: a non-square `a` (`a must be square, got 2 x 3`),
  a wrong-length `b` (`b must have 2 entries (one per row of a), got 1`) and a
  singular or ill-conditioned `a` (`a is singular or too ill-conditioned ...`)
  are errors. `[[1,2],[2,4]]` is singular; `[[1,0],[0,1e-11]]` is refused too
  as ill-conditioned. Report "no unique solution" rather than inventing one.
- `linalg_ops` `{ op, a, b? }`, matrices up to 100 x 100: `det` -> `{ value }`
  (`[[1,2],[3,4]]` -> `-2`), `rank` -> `{ rank }` (`[[1,2],[2,4]]` -> `1`),
  `inv` -> `{ inverse }` (`[[4,7],[2,6]]` -> `[[0.6000000000000001,-0.7000000000000001],[-0.2,0.4]]`;
  round before quoting; singular input is an error), `matmul` (needs `b`)
  -> `{ shape, result }` (`[[1,2],[3,4]]` x `[[5,6],[7,8]]` -> `[[19,22],[43,50]]`).
- `stats_summary` `{ values: number[] }` -> `count, mean, populationStd,
  sampleStd, min, max, median`.
- `tensor_pipeline` `{ data: number[][], ops: [{ op, axis?, scalar?, shape? }] }`
  runs up to 16 named ops in order and returns `{ shape, result }`.
  Ops: sum, mean, min, max (optional `axis`), abs, exp, log, sqrt, neg,
  transpose, reshape (needs `shape`), addScalar and mulScalar (need `scalar`).
  There is no way to run custom code; an unknown op is an error.

Details and patterns: `references/patterns.md`.
