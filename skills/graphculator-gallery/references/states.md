# Saved state shapes

Always confirm with `gallery_get`; these are summaries of the built-in seeds.

## multi (`seed-multi-1`, "sin(x) and cos(x)")
```json
{
  "v": 1,
  "rows": [
    { "source": "sin(x)", "color": 2450411, "visible": true, "params": {} },
    { "source": "cos(x)", "color": 14433324, "visible": true, "params": {} }
  ],
  "viewport": { "xMin": -10, "xMax": 10, "yMin": -10, "yMax": 10 },
  "annotations": [],
  "mode": "float"
}
```
`rows[].source` is an expression string in the same syntax the math tools
accept, so you can pass it straight to `symbolic_differentiate` etc.
`color` is a 24-bit integer RGB value.

## Other kinds
Seed ids for each kind, useful as templates:

| kind | seed id |
|------|---------|
| complex | `seed-complex-1` |
| geometry | `seed-geometry-1` |
| surface-3d | `seed-surface3d-1` |
| ode | `seed-ode-1` |
| ode-system | `seed-ode-system-1` |
| regression | `seed-regression-1` |
| statistics | `seed-statistics-1` |
| systems | `seed-systems-1` |
| notebook | `seed-notebook-1` |
