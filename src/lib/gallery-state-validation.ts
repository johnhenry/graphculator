/**
 * Validation for `gallery_save`'s `state` (MCP write path). A state is
 * accepted only if the same per-kind codec the app uses when a panel loads
 * it (`decodeXState(encodeXState(state))`, which also does the app's own
 * version upgrades) accepts it, and it is within the size limits below. The
 * state is stored exactly as given (never the decoded/upgraded copy), so
 * previously valid saves are unchanged byte for byte.
 *
 * Failures name the offending field path where it can be found; the codecs
 * only answer yes/no, so the path is located by probing them (removing a key,
 * or isolating one array element) rather than by re-implementing each shape.
 */
import { decodeComplexState, encodeComplexState } from "./complex-state.ts";
import { GALLERY_SEEDS } from "./gallery-seeds.ts";
import { decodeGeometryState, encodeGeometryState } from "./geometry-state.ts";
import { decodeLinked3DState, encodeLinked3DState } from "./linked3d-state.ts";
import { decodeMultiGraphState, encodeMultiGraphState } from "./multi-graph-state.ts";
import { decodeNotebookState, encodeNotebookState } from "./notebook-state.ts";
import { decodeOdeState, encodeOdeState } from "./ode-state.ts";
import { decodeOdeSystemState, encodeOdeSystemState } from "./ode-system-state.ts";
import { decodeRegressionState, encodeRegressionState } from "./regression-state.ts";
import type { SavedGraphKind } from "./saved-graphs.ts";
import { decodeStatisticsState, encodeStatisticsState } from "./statistics-state.ts";
import { decodeSystemState, encodeSystemState } from "./system-state.ts";

export const MAX_TITLE_LENGTH = 200;
/** Serialized size cap for one saved state (UTF-8 bytes of its JSON). */
export const MAX_STATE_BYTES = 256 * 1024;
export const MAX_STRING_LENGTH = 20_000;
export const MAX_ARRAY_LENGTH = 5_000;
export const MAX_OBJECT_KEYS = 500;
export const MAX_DEPTH = 12;

/** The app's own load check per kind: encode then decode, as a panel does on reopen. */
const ROUND_TRIP: Record<SavedGraphKind, (state: any) => unknown> = {
  multi: (s) => decodeMultiGraphState(encodeMultiGraphState(s)),
  notebook: (s) => decodeNotebookState(encodeNotebookState(s)),
  geometry: (s) => decodeGeometryState(encodeGeometryState(s)),
  "surface-3d": (s) => decodeLinked3DState(encodeLinked3DState(s)),
  ode: (s) => decodeOdeState(encodeOdeState(s)),
  "ode-system": (s) => decodeOdeSystemState(encodeOdeSystemState(s)),
  regression: (s) => decodeRegressionState(encodeRegressionState(s)),
  statistics: (s) => decodeStatisticsState(encodeStatisticsState(s)),
  systems: (s) => decodeSystemState(encodeSystemState(s)),
  complex: (s) => decodeComplexState(encodeComplexState(s)),
};

function isLoadable(kind: SavedGraphKind, state: unknown): boolean {
  try {
    return ROUND_TRIP[kind](state) !== null;
  } catch {
    return false;
  }
}

/** Walks the value checking size limits; returns a problem naming the path, or null. */
function checkLimits(value: unknown, path: string, depth: number): string | null {
  if (typeof value === "string") {
    return value.length > MAX_STRING_LENGTH ? `${path} is a string of ${value.length} characters (max ${MAX_STRING_LENGTH})` : null;
  }
  if (typeof value !== "object" || value === null) return null;
  if (depth > MAX_DEPTH) return `${path} is nested deeper than ${MAX_DEPTH} levels`;
  if (Array.isArray(value)) {
    if (value.length > MAX_ARRAY_LENGTH) return `${path} has ${value.length} items (max ${MAX_ARRAY_LENGTH})`;
    for (let i = 0; i < value.length; i++) {
      const p = checkLimits(value[i], `${path}[${i}]`, depth + 1);
      if (p) return p;
    }
    return null;
  }
  const entries = Object.entries(value);
  if (entries.length > MAX_OBJECT_KEYS) return `${path} has ${entries.length} keys (max ${MAX_OBJECT_KEYS})`;
  for (const [k, v] of entries) {
    const p = checkLimits(v, `${path}.${k}`, depth + 1);
    if (p) return p;
  }
  return null;
}

function without<T extends object>(obj: T, key: string): T {
  const copy: any = Array.isArray(obj) ? [...obj] : { ...obj };
  delete copy[key];
  return copy;
}

/** Best-effort field path for a state the codec rejected: the first field whose replacement by a known-good value makes it loadable. */
function locateProblem(kind: SavedGraphKind, state: Record<string, unknown>): string {
  const template = GALLERY_SEEDS.find((s) => s.kind === kind)?.state as unknown as Record<string, unknown> | undefined;
  const describe = (path: string, present: boolean) => `${path} ${present ? "has the wrong type or value" : "is missing"}`;
  // An array field: isolate each element to find the first bad one, then the bad key inside it.
  for (const [key, value] of Object.entries(state)) {
    if (!Array.isArray(value) || (template && !(key in template))) continue;
    const isolate = (el: unknown) => ({ ...state, [key]: [el] });
    const good = value.find((el) => isLoadable(kind, isolate(el))) ?? (Array.isArray(template?.[key]) ? (template![key] as unknown[])[0] : undefined);
    for (let i = 0; i < value.length; i++) {
      const el = value[i];
      if (isLoadable(kind, isolate(el))) continue;
      if (typeof el === "object" && el !== null && !Array.isArray(el) && typeof good === "object" && good !== null) {
        for (const sub of new Set([...Object.keys(good), ...Object.keys(el)])) {
          const swapped = sub in good ? { ...el, [sub]: (good as any)[sub] } : without(el, sub);
          if (isLoadable(kind, isolate(swapped))) return describe(`state.${key}[${i}].${sub}`, sub in el);
        }
      }
      return `state.${key}[${i}] is not a valid entry`;
    }
  }
  // A top-level field is the culprit if swapping in the known-good value (or dropping it) makes the state loadable.
  for (const key of new Set([...Object.keys(template ?? {}), ...Object.keys(state)])) {
    const fixed = template && key in template ? { ...state, [key]: template[key] } : without(state, key);
    if (isLoadable(kind, fixed)) return describe(`state.${key}`, key in state);
  }
  return `state does not match the "${kind}" shape (check state.v)`;
}

/** Returns a message naming the problem, or null when the save is acceptable. */
export function validateGallerySave(title: string, kind: SavedGraphKind, state: unknown): string | null {
  if (title.length > MAX_TITLE_LENGTH) return `title is ${title.length} characters (max ${MAX_TITLE_LENGTH})`;
  if (typeof state !== "object" || state === null || Array.isArray(state)) return "state must be a JSON object";
  const size = Buffer.byteLength(JSON.stringify(state), "utf8");
  if (size > MAX_STATE_BYTES) return `state is ${size} bytes (max ${MAX_STATE_BYTES})`;
  const limit = checkLimits(state, "state", 0);
  if (limit) return limit;
  if (!isLoadable(kind, state)) return locateProblem(kind, state as Record<string, unknown>);
  return null;
}
