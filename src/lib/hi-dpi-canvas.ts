/**
 * High-DPI rendering for on-screen canvases (issue #427).
 *
 * Every panel draws in a fixed logical size (its WIDTH/HEIGHT constants).
 * `drawHiDpi` keeps that true for the drawing code while giving the canvas a
 * backing store of `logical size * devicePixelRatio` and a matching transform,
 * so curves and text are crisp and nothing else has to know the ratio. The CSS
 * width stays the logical one, so layout and `canvasEventPoint` (which works
 * from the element's on-screen rectangle) are unaffected.
 *
 * The last drawing of each canvas is remembered for two reasons: to repeat it
 * when the ratio changes (window moved to another monitor, browser zoom), and
 * so `canvasAt1x` can hand exporters the same picture at the logical size --
 * "Download PNG" must not change size with the screen it was clicked on.
 */
import type * as THREE from "three";

/** Browser zoom multiplies devicePixelRatio, so an uncapped backing store can reach hundreds of MB. */
const MAX_2D_RATIO = 4;
/** Fill rate, not sharpness, is the limit for WebGL on 3x phones. */
export const MAX_3D_RATIO = 2;

/** The display's pixel ratio clamped to [1, max]; 1 where there is no window (SSR, tests). */
export function displayPixelRatio(max: number): number {
  const ratio = typeof window === "undefined" ? 1 : window.devicePixelRatio;
  return Number.isFinite(ratio) ? Math.min(Math.max(ratio, 1), max) : 1;
}

const ratioListeners = new Set<() => void>();

/** A resolution media query only matches one ratio, so a fresh one is made after every change. */
function watchPixelRatio(): void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
  window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener(
    "change",
    () => {
      watchPixelRatio();
      for (const listener of [...ratioListeners]) listener();
    },
    { once: true },
  );
}

let watching = false;

/** Calls `listener` whenever the display's pixel ratio changes; returns the unsubscribe function. */
export function onPixelRatioChange(listener: () => void): () => void {
  if (!watching) {
    watching = true;
    watchPixelRatio();
  }
  ratioListeners.add(listener);
  return () => ratioListeners.delete(listener);
}

type Draw = (ctx: CanvasRenderingContext2D) => void;

interface Drawn2D {
  width: number;
  height: number;
  draw: Draw;
}

const drawn2D = new WeakMap<HTMLCanvasElement, Drawn2D>();
const snapshots3D = new WeakMap<HTMLCanvasElement, () => HTMLCanvasElement>();
/** Weak, so an unmounted panel's canvas (and the state its draw closure holds) can still be collected. */
const mounted2D = new Set<WeakRef<HTMLCanvasElement>>();

function redrawAll(): void {
  for (const ref of [...mounted2D]) {
    const canvas = ref.deref();
    const last = canvas && drawn2D.get(canvas);
    if (!canvas || !last) mounted2D.delete(ref);
    else if (canvas.isConnected) paint(canvas, last);
  }
}

/** Keeps the element exactly as large as an unscaled `width`-pixel canvas would be, its border included. */
function pinLayoutWidth(canvas: HTMLCanvasElement, width: number): void {
  const { borderLeftWidth, borderRightWidth } = window.getComputedStyle(canvas);
  canvas.style.boxSizing = "border-box";
  canvas.style.width = `${width + (Number.parseFloat(borderLeftWidth) || 0) + (Number.parseFloat(borderRightWidth) || 0)}px`;
}

function paint(canvas: HTMLCanvasElement, { width, height, draw }: Drawn2D): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const ratio = displayPixelRatio(MAX_2D_RATIO);
  const backingWidth = Math.round(width * ratio);
  const backingHeight = Math.round(height * ratio);
  const scaled = backingWidth !== width || backingHeight !== height;
  // Assigning either dimension clears the canvas and resets its context, so only do it on a real change.
  if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
    canvas.width = backingWidth;
    canvas.height = backingHeight;
    // The second case: an earlier, scaled drawing pinned the width (window since dragged to a 1x monitor).
    if (scaled || canvas.style.width) pinLayoutWidth(canvas, width);
  }
  if (scaled) ctx.setTransform(backingWidth / width, 0, 0, backingHeight / height, 0, 0);
  draw(ctx);
}

/**
 * Draws into an on-screen canvas at the display's resolution. `draw` works in
 * `width` x `height` logical pixels and must repaint everything (it runs again
 * on its own when the pixel ratio changes). Does nothing for a null canvas.
 */
export function drawHiDpi(canvas: HTMLCanvasElement | null | undefined, width: number, height: number, draw: Draw): void {
  if (!canvas) return;
  if (!drawn2D.has(canvas)) {
    for (const ref of mounted2D) if (!ref.deref()) mounted2D.delete(ref);
    mounted2D.add(new WeakRef(canvas));
    onPixelRatioChange(redrawAll);
  }
  const drawing = { width, height, draw };
  drawn2D.set(canvas, drawing);
  paint(canvas, drawing);
}

/**
 * `putImageData` at the origin that also works under `drawHiDpi`'s transform,
 * which plain `putImageData` ignores (it would fill only the top-left corner).
 */
export function putRaster(ctx: CanvasRenderingContext2D, image: ImageData): void {
  if (typeof ctx.getTransform !== "function" || ctx.getTransform().isIdentity) {
    ctx.putImageData(image, 0, 0);
    return;
  }
  const buffer = document.createElement("canvas");
  buffer.width = image.width;
  buffer.height = image.height;
  buffer.getContext("2d")?.putImageData(image, 0, 0);
  ctx.drawImage(buffer, 0, 0);
}

/**
 * Sizes an on-screen WebGL renderer to `width` x `height` CSS pixels at the
 * display's resolution (capped at `MAX_3D_RATIO`) and keeps it matched when the
 * ratio changes. The caller's animation loop repaints it. Returns a cleanup
 * function. Renderers built for an export must not use this.
 */
export function fitRendererToDisplay(
  renderer: THREE.WebGLRenderer,
  width: number,
  height: number,
  scene: THREE.Scene,
  camera: THREE.Camera,
): () => void {
  const canvas = renderer.domElement;
  // updateStyle=false, with only the width pinned: the global `canvas { max-width: 100%; height: auto }` rule still scales it down on phones.
  renderer.setSize(width, height, false);
  pinLayoutWidth(canvas, width);
  const fit = () => renderer.setPixelRatio(displayPixelRatio(MAX_3D_RATIO));
  fit();
  snapshots3D.set(canvas, () => {
    if (renderer.getPixelRatio() === 1) return canvas;
    renderer.setPixelRatio(1);
    renderer.render(scene, camera);
    const copy = document.createElement("canvas");
    copy.width = canvas.width;
    copy.height = canvas.height;
    copy.getContext("2d")?.drawImage(canvas, 0, 0);
    fit();
    renderer.render(scene, camera);
    return copy;
  });
  return onPixelRatioChange(fit);
}

/** The canvas's current picture at its logical size, whatever the display: the canvas itself on a 1x display, otherwise a fresh 1x rendering. */
export function canvasAt1x(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const snapshot = snapshots3D.get(canvas);
  if (snapshot) return snapshot();
  const last = drawn2D.get(canvas);
  if (!last || (canvas.width === last.width && canvas.height === last.height)) return canvas;
  const copy = document.createElement("canvas");
  copy.width = last.width;
  copy.height = last.height;
  const ctx = copy.getContext("2d");
  if (!ctx) return canvas;
  last.draw(ctx);
  return copy;
}
