# Errors and recovery

Every tool failure is a result with `isError: true` and `Error: <message>`.

| Message (starts with) | Cause | Fix |
|-----------------------|-------|-----|
| parse error text from the expression parser | Unsupported or malformed expression | Run `symbolic_parse` on smaller pieces; use `*` for multiplication and `^` for powers |
| `provide both lower and upper for a definite integral, or neither` | Only one bound given to `symbolic_integrate` | Pass both bounds, or neither |
| `expression may contain at most one '='` | `symbolic_solve` got `a = b = c` | Send a single equation |
| `unknown op "<op>" -- the closed op set is: ...` | Bad op name in `tensor_pipeline` | Use one of the listed ops |
| `<x> requires a shape parameter` / `scalar parameter` | Step missing its argument | Add `shape` (reshape) or `scalar` (addScalar, mulScalar) |
| `a rows must all have the same length` / `must be a non-empty 2-D array` | Ragged or empty matrix | Fix the matrix; pass a square `a` to `linalg_solve` (a non-square one is not rejected but its output is meaningless) |
| `... exceeds the 1000000-element cap` | Input too large | Reduce the input |
| `Unknown or deleted saved graph.` | `gallery_get` id not found | Call `gallery_list` and use an id from it |
| `Invalid cursor "<x>": ...` | `gallery_list` cursor was not one returned by a previous call | Omit `cursor`, or pass the `nextCursor` value exactly |
| `Rejected, nothing saved: <path> ...` | `gallery_save` state failed validation or a size limit | Fix the named field, starting from a `gallery_get` template; see `graphculator-gallery` |

If an argument fails schema validation (wrong type, missing field) the result
is also `isError: true`, with text starting `Input validation error: Invalid
arguments for tool <name>:` followed by the offending field.
