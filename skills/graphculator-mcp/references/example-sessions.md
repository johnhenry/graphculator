# Example sessions

All arguments below are the exact `arguments` objects for `tools/call`.

## Find the extrema of a function

1. `symbolic_differentiate` `{ "expression": "x^3 - 3*x", "variable": "x" }`
   -> `{ "text": "3*x^2 - 3", ... }`
2. `symbolic_solve` `{ "expression": "3*x^2 - 3", "variable": "x" }`
   -> solutions `1` and `-1` (order is not guaranteed)
3. `symbolic_evaluate` `{ "expression": "x^3 - 3*x", "variables": { "x": 1 } }`
   -> `{ "value": -2 }` (and `2` for x = -1)

## Area under a curve

`symbolic_integrate` `{ "expression": "x^2", "variable": "x", "lower": 0, "upper": 3 }`
-> `{ "value": 9 }`

Omit `lower` and `upper` for the antiderivative (text + LaTeX, no `+C`).
Supplying only one of them is an error.

## Solve a 2x2 system

`linalg_solve` `{ "a": [[2, 1], [1, 3]], "b": [5, 10] }` -> `{ "x": [1, 3] }`

A singular matrix is an error, not a guess: `{ "a": [[1, 2], [2, 4]], "b": [1, 2] }`
-> `Error: a is singular or too ill-conditioned ...`. Success also reports
`residualNorm`: the 2x2 call above returns `{ "x": [1, 3], "residualNorm": 0 }`.

## Solve a system written as equations

`symbolic_solve_system` `{ "equations": ["2*x + y = 5", "x - y = 1"], "variables": ["x", "y"] }`
-> `{ "solution": { "x": 2, "y": 1 } }`

## A limit, then handle a one-sided disagreement

1. `symbolic_limit` `{ "expression": "sin(x)/x", "point": 0 }` -> `{ "value": 1 }`
2. `symbolic_limit` `{ "expression": "abs(x)/x", "point": 0 }` -> error naming
   `left = -1, right = 1`; retry with `"direction": "right"` -> `{ "value": 1 }`

Limits are numeric: round what you report, and never read `null` as 0.

## Factor, then check by expanding

1. `symbolic_factor` `{ "expression": "x^3-6*x^2+11*x-6" }` -> `(x - 1)*(x - 2)*(x - 3)`
2. `symbolic_expand` `{ "expression": "(x - 1)*(x - 2)*(x - 3)" }` -> `x^3 - 6*x^2 + 11*x - 6`

## Matrix facts

`linalg_ops` `{ "op": "det", "a": [[1, 2], [3, 4]] }` -> `{ "value": -2 }`;
`{ "op": "rank", "a": [[1, 2], [2, 4]] }` -> `{ "rank": 1 }`.

## Summarize data

`stats_summary` `{ "values": [2, 4, 4, 4, 5, 5, 7, 9] }` -> count, mean,
populationStd, sampleStd, min, max, median.

## Read a saved graph

1. `gallery_list` `{}` -> array of `{ id, title, kind, createdAt, readOnly? }` (up to 50; pass `cursor` from the "More entries remain" note for the rest)
2. `gallery_get` `{ "id": "seed-multi-1" }` -> the full state JSON
   (`rows` with the plotted expressions, `viewport`, `mode`).
