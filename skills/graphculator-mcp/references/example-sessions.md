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

## Summarize data

`stats_summary` `{ "values": [2, 4, 4, 4, 5, 5, 7, 9] }` -> count, mean,
populationStd, sampleStd, min, max, median.

## Read a saved graph

1. `gallery_list` `{}` -> array of `{ id, title, kind, createdAt, readOnly? }` (up to 50; pass `cursor` from the "More entries remain" note for the rest)
2. `gallery_get` `{ "id": "seed-multi-1" }` -> the full state JSON
   (`rows` with the plotted expressions, `viewport`, `mode`).
