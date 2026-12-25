import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { createCanvas } from "@napi-rs/canvas";
import { canvasAt1x, displayPixelRatio, drawHiDpi, fitRendererToDisplay, MAX_3D_RATIO, putRaster } from "./hi-dpi-canvas.ts";

// Real pixels (via @napi-rs/canvas) with just enough of a browser around them.
type Canvas = HTMLCanvasElement;
const context = (canvas: Canvas): CanvasRenderingContext2D => canvas.getContext("2d")!;
let changeListeners: Array<() => void> = [];

function makeCanvas(width: number, height: number): Canvas {
  return Object.assign(createCanvas(width, height), { style: {}, isConnected: true }) as unknown as Canvas;
}

const fakeWindow = {
  devicePixelRatio: 1,
  getComputedStyle: () => ({ borderLeftWidth: "1px", borderRightWidth: "1px" }),
  matchMedia: () => ({ addEventListener: (_: string, listener: () => void) => changeListeners.push(listener) }),
};

function moveToMonitor(ratio: number): void {
  fakeWindow.devicePixelRatio = ratio;
  const listeners = changeListeners;
  changeListeners = [];
  for (const listener of listeners) listener();
}

beforeEach(() => {
  fakeWindow.devicePixelRatio = 1;
  Object.assign(globalThis, { window: fakeWindow, document: { createElement: () => makeCanvas(1, 1) } });
});
afterEach(() => {
  Reflect.deleteProperty(globalThis, "window");
  Reflect.deleteProperty(globalThis, "document");
});

function picture(ctx: CanvasRenderingContext2D): void {
  ctx.clearRect(0, 0, 60, 40);
  ctx.strokeStyle = "#c00";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(3, 5);
  ctx.lineTo(55, 33);
  ctx.stroke();
  ctx.fillStyle = "#00c";
  ctx.fillRect(50, 30, 10, 10);
}

const pixels = (canvas: Canvas) => Buffer.from(context(canvas).getImageData(0, 0, canvas.width, canvas.height).data);

function directDrawing(width: number, height: number, scale: number): Canvas {
  const canvas = makeCanvas(width * scale, height * scale);
  const ctx = context(canvas);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  picture(ctx);
  return canvas;
}

test("displayPixelRatio clamps to [1, max] and is 1 without a window", () => {
  for (const [ratio, expected] of [[1, 1], [2, 2], [3, 2], [0.5, 1]] as const) {
    fakeWindow.devicePixelRatio = ratio;
    assert.equal(displayPixelRatio(MAX_3D_RATIO), expected);
  }
  Reflect.deleteProperty(globalThis, "window");
  assert.equal(displayPixelRatio(2), 1);
});

test("on a 1x display the canvas is drawn exactly as before", () => {
  const canvas = makeCanvas(60, 40);
  drawHiDpi(canvas, 60, 40, picture);
  assert.deepEqual([canvas.width, canvas.height, canvas.style.width], [60, 40, undefined]);
  assert.ok(pixels(canvas).equals(pixels(directDrawing(60, 40, 1))));
  assert.equal(canvasAt1x(canvas), canvas);
});

test("on a 2x display the backing store doubles, the layout size (60 plus its border) stays, and repeated draws don't compound the scale", () => {
  fakeWindow.devicePixelRatio = 2;
  const canvas = makeCanvas(60, 40);
  drawHiDpi(canvas, 60, 40, picture);
  drawHiDpi(canvas, 60, 40, picture);
  assert.deepEqual([canvas.width, canvas.height, canvas.style.width], [120, 80, "62px"]);
  assert.ok(pixels(canvas).equals(pixels(directDrawing(60, 40, 2))));
});

test("canvasAt1x gives exporters the same pixels a 1x display would show", () => {
  fakeWindow.devicePixelRatio = 2;
  const canvas = makeCanvas(60, 40);
  drawHiDpi(canvas, 60, 40, picture);
  const copy = canvasAt1x(canvas) as Canvas;
  assert.deepEqual([copy.width, copy.height], [60, 40]);
  assert.ok(pixels(copy).equals(pixels(directDrawing(60, 40, 1))));
});

test("a canvas is redrawn when the ratio changes, more than once, and back to 1x", () => {
  const canvas = makeCanvas(60, 40);
  drawHiDpi(canvas, 60, 40, picture);
  for (const ratio of [2, 1.5, 1]) {
    moveToMonitor(ratio);
    assert.equal(canvas.width, 60 * ratio);
    assert.ok(pixels(canvas).equals(pixels(directDrawing(60, 40, ratio))), `ratio ${ratio}`);
  }
});

test("putRaster fills the whole canvas under a scaled transform", () => {
  fakeWindow.devicePixelRatio = 2;
  const canvas = makeCanvas(8, 8);
  drawHiDpi(canvas, 8, 8, (ctx) => {
    const image = ctx.createImageData(8, 8);
    for (let i = 0; i < image.data.length; i += 4) image.data.set([10, 200, 30, 255], i);
    putRaster(ctx, image);
  });
  const all = pixels(canvas);
  assert.equal(all.length, 16 * 16 * 4);
  for (let i = 0; i < all.length; i += 4) assert.deepEqual([...all.subarray(i, i + 4)], [10, 200, 30, 255]);
});

test("a WebGL renderer follows the display's ratio up to 2, exports at 1x, and stops following after cleanup", () => {
  fakeWindow.devicePixelRatio = 3;
  let ratio = 1;
  const rendered: number[] = [];
  const domElement = makeCanvas(1, 1);
  const size = { width: 0, height: 0 };
  const apply = () => Object.assign(domElement, { width: size.width * ratio, height: size.height * ratio });
  const renderer = {
    domElement,
    setSize: (width: number, height: number) => (Object.assign(size, { width, height }), apply()),
    setPixelRatio: (r: number) => ((ratio = r), apply()),
    getPixelRatio: () => ratio,
    render: () => rendered.push(ratio),
  };
  const release = fitRendererToDisplay(renderer as never, 60, 40, {} as never, {} as never);
  assert.deepEqual([domElement.width, domElement.height, domElement.style.width], [120, 80, "62px"]);

  const copy = canvasAt1x(domElement);
  assert.deepEqual([copy.width, copy.height], [60, 40]);
  assert.deepEqual(rendered, [1, 2], "rendered once at 1x for the export, then restored");
  assert.equal(domElement.width, 120);

  moveToMonitor(1);
  assert.equal(domElement.width, 60);
  release();
  moveToMonitor(2);
  assert.equal(domElement.width, 60);
});
