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

## Check a limit or series numerically
`symbolic_limit` and `symbolic_taylor` are approximate. Compare against
`symbolic_evaluate` near the point (for `sin(x)/x`, evaluate at `x = 0.001`),
and treat `null` as "unknown", not 0.

## Expand/factor round trip
`symbolic_factor` then `symbolic_expand` on the result should give back the
original: `x^3-6*x^2+11*x-6` -> `(x - 1)*(x - 2)*(x - 3)` -> `x^3 - 6*x^2 + 11*x - 6`.

## Linear systems: text or matrix
Equations written as text (`2*x + y = 5`): `symbolic_solve_system`. A matrix
`A` and vector `b`: `linalg_solve`; if it errors on singular input, `linalg_ops`
`rank` shows why. There is no least-squares tool.

## Row/column reductions with tensor_pipeline
`{ "data": [[1,2],[3,4]], "ops": [{"op":"sum","axis":0}] }` sums down columns.
Chain `transpose` then `mean` with `axis` to switch direction. `reshape`
needs the total element count to stay the same.

## Large inputs
Numeric tools reject more than 1,000,000 elements (`linalg_ops` 100 x 100,
`linalg_solve` 500 x 500). The newer symbolic tools reject expressions over
2000 characters, and stop a computation after 5 seconds. Summarize with
`stats_summary` on a sample, or split the work across calls.

## Don't
- Don't send LaTeX as `expression`; send the plain `text` form.
- Don't expect `+C` on indefinite integrals.
- Don't assume numeric results are exact; the core `symbolic_*` tools are, but
  `symbolic_limit`, `symbolic_taylor` and `symbolic_factor` can return
  decimals or approximations, and `symbolic_evaluate` and the numeric tools are
  floating point.
