// Register the exposed fabric on each painted body. Work in rig coordinates so
// outfits with different atlas scales share one mask in the compositor.
const fs = require("node:fs");
const path = require("node:path");
const { loadAvatarModules } = require("./avatar-modules.cjs");
const { createPixelReader } = require("./avatar-pixels.cjs");
const { sampler } = createPixelReader();
const app = loadAvatarModules((x) => x);
const { kitBody } = app("./src/features/profile/avatar-kit");
const { poses, outfits, buildNames } = app(
  "./src/features/profile/avatar-look",
);
function hem(sample, outfit, x) {
  // Read up from below the longest coat. The six shirts and their
  // bindings are cooler, brighter, or more saturated than the suede.
  const min = [400, 362, 365, 362, 367, 365][outfit];
  const max = [496, 496, 496, 582, 496, 496][outfit];
  let n = 0;
  for (let y = max; y >= min; y--) {
    const pixel = sample.pixel(x, y);
    const r = pixel >>> 24,
      g = (pixel >>> 16) & 255,
      b = (pixel >>> 8) & 255;
    const trim =
      outfit === 3 &&
      ((b > r * 1.04 && (r > 36 || x < 174 || x > 224)) ||
        (r > 77 && r - b > r * 0.42));
    const shirt =
      r > 155 ||
      r < g * 1.1 ||
      b > g * 0.97 ||
      r > g * (outfit === 1 ? 1.51 : 1.68);
    n =
      (pixel & 255) > 127 && (outfit === 3 ? trim || r > 160 : shirt)
        ? n + 1
        : 0;
    if (n === 3) return y + 3;
  }
  return min;
}
function outline(sample, outfit) {
  const points = Array.from({ length: 161 }, (_, i) =>
    hem(sample, outfit, 40 + 2 * i),
  );
  const top = points.map(
    (v, i) =>
      points.slice(Math.max(0, i - 2), i + 3).sort((a, b) => a - b)[2] ?? v,
  );
  // Preserve corners and long sloping hems without storing one point per texel.
  function segment(i, j) {
    let err = 1.75,
      pivot = 0;
    for (let k = i + 1; k < j; k++) {
      const dy = Math.abs(
        top[k] - top[i] - ((top[j] - top[i]) * (k - i)) / (j - i),
      );
      if (dy > err) {
        err = dy;
        pivot = k;
      }
    }
    if (!pivot) return "L" + (40 + j * 2) + " " + top[j];
    return segment(i, pivot) + segment(pivot, j);
  }
  return "M40 " + top[0] + segment(0, 160) + "V709H40Z";
}
const fits = outfits.map((_, o) =>
  [0, 1].map((b) =>
    poses.map((_, p) =>
      buildNames.map((_, i) => outline(sampler(kitBody(o, i, p, b)), o)),
    ),
  ),
);
const file = path.join(
  __dirname,
  "../src/features/profile/avatar-trouser-fits.json",
);
const result = JSON.stringify(fits, null, 2) + "\n";
if (process.argv.includes("--check")) {
  // A Windows checkout stores CRLF; the content is what must match.
  if (fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n") !== result)
    throw Error("Rebuild trouser fits with npm run avatar:items");
} else fs.writeFileSync(file, result);
