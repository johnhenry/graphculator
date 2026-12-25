/**
 * Validation for every write to the shared gallery: the MCP `gallery_save`
 * tool and the app's own `saveGraph` server function. A state is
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

/** Runtime check of a caller-supplied kind (a server function's argument types are not enforced). */
export function isSavedGraphKind(kind: unknown): kind is SavedGraphKind {
  return typeof kind === "string" && Object.hasOwn(ROUND_TRIP, kind);
}

/**
 * Walks the value checking size limits; returns a problem naming the path, or null.
 * `seen.bytes` is a running lower bound of the serialized size. It stops the walk
 * early once it is far past the cap (a smaller overrun gets the exact size
 * below), which matters for values that arrive with shared references (a server
 * function's payload can): a few KB on the wire can expand to an enormous tree.
 */
function checkLimits(value: unknown, path: string, depth: number, seen: { bytes: number }): string | null {
  seen.bytes += typeof value === "string" ? value.length + 2 : 1;
  if (seen.bytes > 4 * MAX_STATE_BYTES) return `state is larger than ${MAX_STATE_BYTES} bytes`;
  if (typeof value === "string") {
    return value.length > MAX_STRING_LENGTH ? `${clip(path)} is a string of ${value.length} characters (max ${MAX_STRING_LENGTH})` : null;
  }
  if (typeof value !== "object" || value === null) return null;
  if (depth > MAX_DEPTH) return `${clip(path)} is nested deeper than ${MAX_DEPTH} levels`;
  if (Array.isArray(value)) {
    if (value.length > MAX_ARRAY_LENGTH) return `${clip(path)} has ${value.length} items (max ${MAX_ARRAY_LENGTH})`;
    for (let i = 0; i < value.length; i++) {
      const p = checkLimits(value[i], `${path}[${i}]`, depth + 1, seen);
      if (p) return p;
    }
    return null;
  }
  const entries = Object.entries(value);
  if (entries.length > MAX_OBJECT_KEYS) return `${clip(path)} has ${entries.length} keys (max ${MAX_OBJECT_KEYS})`;
  for (const [k, v] of entries) {
    if (v === undefined) continue; // dropped by JSON.stringify, so it takes no space
    seen.bytes += k.length + 3;
    const p = checkLimits(v, `${path}.${k}`, depth + 1, seen);
    if (p) return p;
  }
  return null;
}

function without<T extends object>(obj: T, key: string): T {
  const copy: any = Array.isArray(obj) ? [...obj] : { ...obj };
  delete copy[key];
  return copy;
}

/** Probing budget for `locateProblem`: loader calls and wall-clock ms, so a rejected 256 KiB state can't hold the event loop. */
export const MAX_PROBES = 48;
export const MAX_PROBE_MS = 75;
const MAX_PATH_CHARS = 160;

const clip = (path: string) => (path.length > MAX_PATH_CHARS ? `${path.slice(0, MAX_PATH_CHARS)}...` : path);

/**
 * Best-effort field path for a state the codec rejected. A top-level field is
 * the culprit if replacing it with the known-good seed value (or dropping it)
 * makes the state loadable; only then is that field searched further (array
 * elements, then the keys of the first bad element). Work is bounded by
 * MAX_PROBES loader calls / MAX_PROBE_MS: past that, a generic message.
 */
function locateProblem(kind: SavedGraphKind, state: Record<string, unknown>): string {
  const template = GALLERY_SEEDS.find((s) => s.kind === kind)?.state as unknown as Record<string, unknown> | undefined;
  const generic = `state does not match the "${kind}" shape (check state.v)`;
  const deadline = performance.now() + MAX_PROBE_MS;
  let probes = 0;
  class OutOfBudget extends Error {}
  const loadable = (candidate: unknown): boolean => {
    if (probes++ >= MAX_PROBES || performance.now() > deadline) throw new OutOfBudget();
    return isLoadable(kind, candidate);
  };
  const describe = (path: string, present: boolean) => `${clip(path)} ${present ? "has the wrong type or value" : "is missing"}`;
  try {
    for (const key of new Set([...Object.keys(template ?? {}), ...Object.keys(state)])) {
      const fixed = template && key in template ? { ...state, [key]: template[key] } : without(state, key);
      if (!loadable(fixed)) continue;
      const value = state[key];
      if (!Array.isArray(value)) return describe(`state.${key}`, key in state);
      // Everything outside `key` is fine, so an isolated element loads exactly when that element is good.
      const isolate = (el: unknown) => ({ ...state, [key]: [el] });
      const goodEl = (template?.[key] as unknown[] | undefined)?.[0];
      for (let i = 0; i < value.length; i++) {
        const el = value[i];
        if (loadable(isolate(el))) continue;
        if (typeof el === "object" && el !== null && !Array.isArray(el) && typeof goodEl === "object" && goodEl !== null) {
          for (const sub of new Set([...Object.keys(goodEl), ...Object.keys(el)])) {
            const swapped = sub in goodEl ? { ...el, [sub]: (goodEl as any)[sub] } : without(el, sub);
            if (loadable(isolate(swapped))) return describe(`state.${key}[${i}].${sub}`, sub in el);
          }
        }
        return `${clip(`state.${key}[${i}]`)} is not a valid entry`;
      }
      return describe(`state.${key}`, true);
    }
  } catch (e) {
    if (!(e instanceof OutOfBudget)) throw e;
  }
  return generic;
}

/** Returns a message naming the problem, or null when the save is acceptable. */
export function validateGallerySave(title: unknown, kind: unknown, state: unknown): string | null {
  if (typeof title !== "string") return "title must be a string";
  if (!isSavedGraphKind(kind)) return "kind is not a known saved-graph kind";
  if (title.length > MAX_TITLE_LENGTH) return `title is ${title.length} characters (max ${MAX_TITLE_LENGTH})`;
  if (typeof state !== "object" || state === null || Array.isArray(state)) return "state must be a JSON object";
  // Depth/width limits first: they are cheap and keep JSON.stringify below from recursing on a hostile shape.
  const limit = checkLimits(state, "state", 0, { bytes: 0 });
  if (limit) return limit;
  const size = Buffer.byteLength(JSON.stringify(state), "utf8");
  if (size > MAX_STATE_BYTES) return `state is ${size} bytes (max ${MAX_STATE_BYTES})`;
  if (!isLoadable(kind, state)) return locateProblem(kind, state as Record<string, unknown>);
  return null;
}
