# Errors and recovery

Every tool failure is a result with `isError: true` and `Error: <message>`.

| Message (starts with) | Cause | Fix |
|-----------------------|-------|-----|
| parse error text from the expression parser | Unsupported or malformed expression | Run `symbolic_parse` on smaller pieces; use `*` for multiplication and `^` for powers |
| `provide both lower and upper for a definite integral, or neither` | Only one bound given to `symbolic_integrate` | Pass both bounds, or neither |
| `expression may contain at most one '='` | `symbolic_solve` got `a = b = c` | Send a single equation |
| `unknown op "<op>" -- the closed op set is: ...` | Bad op name in `tensor_pipeline` | Use one of the listed ops |
| `<x> requires a shape parameter` / `scalar parameter` | Step missing its argument | Add `shape` (reshape) or `scalar` (addScalar, mulScalar) |
| `a rows must all have the same length` / `must be a non-empty 2-D array` | Ragged or empty matrix | Fix the matrix |
| `a must be square, got R x C` | Non-square `a` for `linalg_solve`, or `linalg_ops` `det`/`inv` | Pass a square matrix |
| `b must have N entries (one per row of a), got M` | Wrong-length `b` for `linalg_solve` | Fix `b` |
| `a is singular or too ill-conditioned ...` | `linalg_solve` or `linalg_ops` `inv` on a matrix with no unique solution/inverse | Report that; use `linalg_ops` `rank` to see why |
| `the one-sided limits differ (left = L, right = R) ...` | `symbolic_limit` across a jump or pole | Call again with `direction` `"left"` or `"right"` |
| `the expression is not smooth at x = C ...` | `symbolic_taylor` at a kink | Choose another `center` |
| `the derivative of order N has M nodes ...` | `symbolic_taylor` order too high | Use the order the message names |
| `expanding this would produce about ... terms, over the 300 limit` | `symbolic_expand` too large | Expand in smaller pieces |
| `solveSystem: the system is singular ...` / `... is not linear in [...]` | `symbolic_solve_system` input | Linear, full-rank systems only |
| `... exceeds the 1000000-element cap` | Input too large | Reduce the input |
| `Unknown or deleted saved graph.` | `gallery_get` id not found | Call `gallery_list` and use an id from it |
| `Invalid cursor "<x>": ...` | `gallery_list` cursor was not one returned by a previous call | Omit `cursor`, or pass the `nextCursor` value exactly |
| `Rejected, nothing saved: <path> ...` | `gallery_save` state failed validation or a size limit | Fix the named field, starting from a `gallery_get` template; see `graphculator-gallery` |

If an argument fails schema validation (wrong type, missing field) the result
is also `isError: true`, with text starting `Input validation error: Invalid
arguments for tool <name>:` followed by the offending field.
