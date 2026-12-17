# Patterns

## Verify before you report
Differentiate, then check at a point: compute `symbolic_differentiate`, then
`symbolic_evaluate` the derivative at x = 1 and compare with a numeric slope
`(f(1+h) - f(1)) / h` for small h using two `symbolic_evaluate` calls.

## Equation with a parameter
`symbolic_solve` `{ "expression": "a*x^2 = 4", "variable": "x" }` solves for x
in terms of `a`. Solve for `a` by passing `"variable": "a"`.

## Row/column reductions with tensor_pipeline
`{ "data": [[1,2],[3,4]], "ops": [{"op":"sum","axis":0}] }` sums down columns.
Chain `transpose` then `mean` with `axis` to switch direction. `reshape`
needs the total element count to stay the same.

## Large inputs
Numeric tools reject more than 1,000,000 elements. Summarize with
`stats_summary` on a sample, or split the work across calls.

## Don't
- Don't send LaTeX as `expression`; send the plain `text` form.
- Don't expect `+C` on indefinite integrals.
- Don't assume numeric results are exact; `symbolic_*` are, `symbolic_evaluate`
  and the numeric tools are floating point.
