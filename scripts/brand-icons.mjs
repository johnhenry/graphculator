// Regenerates every icon derived from public/brand/logo.svg:
//   public/favicon.svg, favicon.ico, apple-touch-icon.png, icon-192.png,
//   icon-512.png, icon-maskable-512.png (all referenced from the HTML head
//   and public/site.webmanifest). Usage: npm run brand:icons
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = join(root, "public");
const logo = readFileSync(join(pub, "brand", "logo.svg"), "utf8");

const png = (svg, size) =>
  new Resvg(svg, { fitTo: { mode: "width", value: size } }).render().asPng();

// favicon.svg is a straight copy so browsers get the vector.
writeFileSync(join(pub, "favicon.svg"), logo);

writeFileSync(join(pub, "apple-touch-icon.png"), png(logo, 180));
writeFileSync(join(pub, "icon-192.png"), png(logo, 192));
writeFileSync(join(pub, "icon-512.png"), png(logo, 512));

// Maskable: full-bleed background, logo shrunk into the 80% safe zone.
const bg = /<rect[^>]*fill="([^"]+)"/.exec(logo)?.[1] ?? "#000000";
const inner = logo.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
const maskable =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">` +
  `<rect width="512" height="512" fill="${bg}"/>` +
  `<g transform="translate(51.2 51.2) scale(0.8)">${inner}</g></svg>`;
writeFileSync(join(pub, "icon-maskable-512.png"), png(maskable, 512));

// favicon.ico: PNG-compressed entries (16/32/48).
const sizes = [16, 32, 48];
const images = sizes.map((s) => png(logo, s));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((s, i) => {
  const o = 6 + 16 * i;
  head[o] = s; head[o + 1] = s;
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(images[i].length, o + 8);
  head.writeUInt32LE(offset, o + 12);
  offset += images[i].length;
});
writeFileSync(join(pub, "favicon.ico"), Buffer.concat([head, ...images]));
console.log("brand icons regenerated from public/brand/logo.svg");
