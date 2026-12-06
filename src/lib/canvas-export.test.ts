import assert from "node:assert/strict";
import { test } from "node:test";
import { pngExportFilename } from "./canvas-export.ts";

test("pngExportFilename: a plain lowercase label", () => {
  assert.equal(pngExportFilename("graphing"), "graphculator-graphing.png");
});

test("pngExportFilename: spaces and mixed case are slugified", () => {
  assert.equal(pngExportFilename("Complex Plane"), "graphculator-complex-plane.png");
});

test("pngExportFilename: special characters collapse to single hyphens", () => {
  assert.equal(pngExportFilename("f(z) = z^2 + 1"), "graphculator-f-z-z-2-1.png");
});

test("pngExportFilename: leading/trailing punctuation is trimmed, not left as a leading/trailing hyphen", () => {
  assert.equal(pngExportFilename("  --signal--  "), "graphculator-signal.png");
});

test("pngExportFilename: an empty or all-punctuation label falls back to 'export'", () => {
  assert.equal(pngExportFilename(""), "graphculator-export.png");
  assert.equal(pngExportFilename("###"), "graphculator-export.png");
});
