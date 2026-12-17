# Patterns

## Verify before you report
Differentiate, then check at a point: compute `symbolic_differentiate`, then
`symbolic_evaluate` the derivative at x = 1 and compare with a numeric slope
`(f(1+h) - f(1)) / h` for small h using two `symbolic_evaluate` calls.

## Equations the solver rejects
`symbolic_solve` only handles polynomials of degree 6 or less in the chosen
variable with numeric coefficients. `a*x^2 = 4` (a symbolic coefficient) and
`sin(x) = 0` both return `solve: expression is not a polynomial in "x" of
degree <= 6.` Substitute numbers for the other symbols first, or solve by
hand and verify with `symbolic_evaluate`.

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
