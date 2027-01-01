const assert = require("node:assert/strict");
const { readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { loadAvatarModules } = require("./avatar-modules.cjs");
const {
  createPixelReader,
  opaque,
  maskTester,
} = require("./avatar-pixels.cjs");

const app = loadAvatarModules((filename) => filename);
const { kitBody, avatarRig } = app("./src/features/profile/avatar-kit");
const { headRegistration, fullAvatarScale, jawBodyMask } = app(
  "./src/features/profile/avatar-fit",
);
const { faceSprite } = app("./src/features/profile/avatar-materials");
const { poseTemplates } = app("./src/features/profile/avatar-matched-data");
const { poseAnatomy } = app("./src/features/profile/avatar-pose-template");
const { facesForBody } = app("./src/features/profile/avatar-creator-choices");
const { bodyTypeNames, buildNames, decodeAvatar, poses, starterAvatar } = app(
  "./src/features/profile/avatar-look",
);
const { sampler } = createPixelReader();
const starter = decodeAvatar(starterAvatar);
const bodyFrame = [38, 80, 324, 718];
const indexes = (list, fn) => list.map((_, index) => fn(index));
const round = (value) => Number(value.toFixed(2));
const pathPoint = ([x, y]) => `${round(x)} ${round(y)}`;
const isOn = (sample, x, y) => opaque(sample.pixel(x, y));

// Keep the contour within the requested tolerance while removing pixel steps.
function simplify(points, tolerance) {
  const [x, y] = points[0];
  const [lastX, lastY] = points.at(-1);
  const dx = lastX - x;
  const dy = lastY - y;
  const length = dx * dx + dy * dy;
  let farthest = tolerance * tolerance;
  let split = -1;
  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = points[i];
    const t = length
      ? Math.max(0, Math.min(1, ((px - x) * dx + (py - y) * dy) / length))
      : 0;
    const distance = (px - x - t * dx) ** 2 + (py - y - t * dy) ** 2;
    if (distance > farthest) {
      farthest = distance;
      split = i;
    }
  }
  if (split < 0) return [points[0], points.at(-1)];
  return [
    ...simplify(points.slice(0, split + 1), tolerance).slice(0, -1),
    ...simplify(points.slice(split), tolerance),
  ];
}

// Walk the outside edges of a sampled alpha mask. Long straight runs share a
// single SVG segment. An area threshold discards stray isolated paint pixels.
function trace(frame, step, contains, minArea) {
  const [left, top, width, height] = frame;
  const cols = Math.ceil(width / step);
  const rows = Math.ceil(height / step);
  const stride = cols + 1;
  const pixels = Array.from({ length: rows }, (_, row) =>
    Uint8Array.from({ length: cols }, (_, col) =>
      contains(left + (col + 0.5) * step, top + (row + 0.5) * step) ? 1 : 0,
    ),
  );
  const edges = new Map();
  const add = (from, to) => {
    const targets = edges.get(from) ?? [];
    targets.push(to);
    edges.set(from, targets);
  };
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (!pixels[y][x]) continue;
      const a = y * stride + x;
      if (!pixels[y - 1]?.[x]) add(a, a + 1);
      if (!pixels[y][x + 1]) add(a + 1, a + 1 + stride);
      if (!pixels[y + 1]?.[x]) add(a + 1 + stride, a + stride);
      if (!pixels[y][x - 1]) add(a + stride, a);
    }
  }
  const paths = [];
  while (edges.size) {
    const start = edges.keys().next().value;
    const points = [];
    let vertex = start;
    do {
      const targets = edges.get(vertex);
      assert.ok(targets?.length, "Open contour");
      points.push([vertex % stride, Math.floor(vertex / stride)]);
      const next = targets.pop();
      if (!targets.length) edges.delete(vertex);
      vertex = next;
    } while (vertex !== start);
    const area =
      points.reduce((total, [x, y], index) => {
        const [nx, ny] = points[(index + 1) % points.length];
        return total + x * ny - y * nx;
      }, 0) *
      step *
      step *
      0.5;
    if (Math.abs(area) < minArea) continue;
    const corners = simplify([...points, points[0]], 1.05).slice(0, -1);
    if (corners.length < 3) continue;
    paths.push(
      "M" +
        corners
          .map(([x, y]) => pathPoint([left + x * step, top + y * step]))
          .join("L") +
        "Z",
    );
  }
  assert.ok(paths.length, `Empty contour for ${frame}`);
  return paths.join("");
}

function bodyPath(look, template) {
  const pose = look.pose;
  const anatomy = template && poseAnatomy(template, look);
  const head = sampler(
    anatomy?.head ?? faceSprite(look.face, pose, look.skin, 0),
  );
  const bodies = template
    ? [
        ...template.garments.map((sprite) => sampler(sprite)),
        sampler(anatomy.arms),
      ]
    : [sampler(kitBody(look.outfit, look.build, pose, look.bodyType))];
  const bodyClip = template ? null : maskTester(jawBodyMask(look, pose));
  const seat = template
    ? { x: 0, y: 0, scale: 1 }
    : headRegistration(look, pose);
  const scale = fullAvatarScale(look.build);
  const { cranialCenterX, soleY } = avatarRig;
  return trace(
    bodyFrame,
    2.4,
    (wx, wy) => {
      const x = cranialCenterX + (wx - cranialCenterX) / scale;
      const y = soleY + (wy - soleY) / scale;
      return (
        isOn(head, (x - seat.x) / seat.scale, (y - seat.y) / seat.scale) ||
        ((!bodyClip || bodyClip(x, y)) &&
          bodies.some((sample) => isOn(sample, x, y)))
      );
    },
    45,
  );
}

const bodies = indexes(poses, (pose) =>
  indexes(bodyTypeNames, (bodyType) =>
    indexes(buildNames, (build) =>
      bodyPath({
        ...starter,
        pose,
        bodyType,
        build,
        face: facesForBody(bodyType)[0],
      }),
    ),
  ),
);
const matched = Object.fromEntries(
  poseTemplates.map((template) => [
    template.id,
    bodyPath({ ...starter, ...template.match }, template),
  ]),
);
const output = join(
  __dirname,
  "../src/features/profile/avatar-outline-data.json",
);
const data = JSON.stringify({ bodyFrame, bodies, matched }) + "\n";
if (process.argv.includes("--check")) {
  assert.equal(
    readFileSync(output, "utf8").replaceAll("\r\n", "\n"),
    data,
    "Avatar outlines are out of date. Run npm run avatar:outlines.",
  );
} else {
  writeFileSync(output, data);
}
console.log("Verified body silhouettes from the registered avatar art.");
