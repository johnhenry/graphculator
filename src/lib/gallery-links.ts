/**
 * Reopen-link builder for saved gallery states, shared by the Gallery page
 * (src/routes/_app/gallery.tsx) and the MCP `gallery_save` result. The link
 * is the panel's own URL with the state encoded in the hash -- the same URL
 * the Gallery's "open" action navigates to -- so it opens the graph with no
 * server round-trip.
 */
import { encodeComplexState, type ComplexState } from "./complex-state.ts";
import { encodeGeometryState, type GeometryState } from "./geometry-state.ts";
import { encodeLinked3DState, type Linked3DState } from "./linked3d-state.ts";
import { encodeMultiGraphState, type MultiGraphState } from "./multi-graph-state.ts";
import { encodeNotebookState, type NotebookState } from "./notebook-state.ts";
import { encodeOdeState, type OdeState } from "./ode-state.ts";
import { encodeOdeSystemState, type OdeSystemState } from "./ode-system-state.ts";
import { encodeRegressionState, type RegressionState } from "./regression-state.ts";
import type { SavedGraphKind, SavedGraphState } from "./saved-graphs.ts";
import { encodeStatisticsState, type StatisticsState } from "./statistics-state.ts";
import { encodeSystemState, type SystemState } from "./system-state.ts";

/** One reopen-href builder per SavedGraphKind -- the tab-hosted kinds (ode/ode-system, regression/statistics/systems) add a `?tab=` search param so CategoryTabs selects the right sibling before that panel's own decoder ever sees the hash (see CategoryTabs.tsx's `syncSearchParam`). */
export const REOPEN_HREF: Record<SavedGraphKind, (state: SavedGraphState) => string> = {
  multi: (state) => `/graphing#${encodeMultiGraphState(state as MultiGraphState)}`,
  notebook: (state) => `/notes#${encodeNotebookState(state as NotebookState)}`,
  geometry: (state) => `/geo#${encodeGeometryState(state as GeometryState)}`,
  "surface-3d": (state) => `/3d#${encodeLinked3DState(state as Linked3DState)}`,
  ode: (state) => `/calculus?tab=ode#${encodeOdeState(state as OdeState)}`,
  "ode-system": (state) => `/calculus?tab=ode-system#${encodeOdeSystemState(state as OdeSystemState)}`,
  regression: (state) => `/data?tab=regression#${encodeRegressionState(state as RegressionState)}`,
  statistics: (state) => `/data?tab=statistics#${encodeStatisticsState(state as StatisticsState)}`,
  systems: (state) => `/data?tab=systems#${encodeSystemState(state as SystemState)}`,
  complex: (state) => `/graphing?tab=complex#${encodeComplexState(state as ComplexState)}`,
};

/**
 * Absolute reopen URL for a saved state, built from `GRAPHCULATOR_PUBLIC_URL`
 * (e.g. `https://graphs.example.org`). Returns `undefined` when the variable
 * is unset or is not an http(s) URL: no host is ever guessed.
 */
export function buildReopenUrl(kind: SavedGraphKind, state: SavedGraphState, publicUrl: string | undefined = process.env.GRAPHCULATOR_PUBLIC_URL): string | undefined {
  const raw = publicUrl?.trim();
  if (!raw) return undefined;
  let base: URL;
  try {
    base = new URL(raw);
  } catch {
    return undefined;
  }
  if (base.protocol !== "https:" && base.protocol !== "http:") return undefined;
  return `${base.origin}${base.pathname.replace(/\/+$/, "")}${REOPEN_HREF[kind](state)}`;
}
