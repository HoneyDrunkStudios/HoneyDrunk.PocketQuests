const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { PNG } = require("pngjs");
const { loadAvatarModules } = require("./avatar-modules.cjs");
const app = loadAvatarModules((filename) => filename);
const { avatarRig, kitBody, kitFace, kitHair } = app(
  "./src/features/profile/avatar-kit.ts",
);
const {
  poses,
  bodyTypeNames,
  buildNames,
  outfits,
  faceNames,
  hairStyles,
  frontPose,
} = app("./src/features/profile/avatar-look.ts");
const pngs = new Map();

function validateSprite(sprite, label) {
  const filename = sprite.atlas.source.uri;
  if (!pngs.has(filename))
    pngs.set(filename, PNG.sync.read(fs.readFileSync(filename)));
  const png = pngs.get(filename);
  assert.deepEqual(
    [png.width, png.height],
    [sprite.atlas.width, sprite.atlas.height],
    `${label}: atlas size`,
  );
  const [x, y, width, height] = sprite.region;
  assert.ok(
    [x, y, width, height].every(Number.isInteger),
    `${label}: integral crop`,
  );
  assert.ok(
    x >= 0 &&
      y >= 0 &&
      width > 0 &&
      height > 0 &&
      x + width <= png.width &&
      y + height <= png.height,
    `${label}: crop bounds`,
  );
  assert.ok(
    sprite.placement.every(Number.isFinite) &&
      sprite.placement[2] > 0 &&
      sprite.placement[3] > 0,
    `${label}: placement`,
  );
  const hasOpaquePixels = Array.from(
    { length: Math.ceil(height / 4) },
    (_, row) => y + row * 4,
  ).some((row) => {
    for (let column = x; column < x + width; column += 4)
      if (png.data[(row * png.width + column) * 4 + 3] > 128) return true;
    return false;
  });
  assert.ok(hasOpaquePixels, `${label}: crop contains no visible art`);
  return png;
}

function neckSocket(sprite, label) {
  validateSprite(sprite, label);
  const [sx, sy, sw, sh] = sprite.region;
  const [x, y, width, height] = sprite.placement;
  assert.equal(y + height, avatarRig.soleY, `${label}: sole anchor`);
  // Below the chin, intersect the authored skin mask to locate the collar opening.
  const sampleY = avatarRig.chinY + 2.5;
  const sourceY = sy + ((sampleY - y) * sh) / height;
  assert.ok(
    sprite.skinMask && !/[^MLZ\d.,\s-]/.test(sprite.skinMask),
    `${label}: export the body skin mask as absolute M/L/Z polygons`,
  );
  const intersections = [];
  for (const contour of sprite.skinMask.split("Z")) {
    const coordinates = Array.from(
      contour.matchAll(/[ML](-?[\d.]+)[ ,]+(-?[\d.]+)/g),
      ([, px, py]) => [Number(px), Number(py)],
    );
    for (let index = 0; index < coordinates.length; index++) {
      const [ax, ay] = coordinates[index];
      const [bx, by] = coordinates[(index + 1) % coordinates.length];
      if (sourceY >= Math.min(ay, by) && sourceY < Math.max(ay, by)) {
        const crossing = ax + ((sourceY - ay) * (bx - ax)) / (by - ay);
        if (crossing >= sx && crossing <= sx + sw)
          intersections.push(x + ((crossing - sx) * width) / sw);
      }
    }
  }
  assert.ok(
    intersections.length >= 2 && intersections.length % 2 === 0,
    `${label}: missing neck edges`,
  );
  const left = Math.min(...intersections);
  const right = Math.max(...intersections);
  assert.ok(
    left > 160 && right < 244 && right - left >= 30 && right - left < 70,
    `${label}: neck does not fit the template`,
  );
  return [(left + right) / 2, right - left].map((value) =>
    Number(value.toFixed(2)),
  );
}

function frontHairCrop(style) {
  const sprite = kitHair(style, frontPose);
  const png = validateSprite(sprite, `Front-facing hair ${style}`);
  // The source sheet is four columns by two rows. Use the whole assigned cell
  // so wisps touching the old tight crop are included without sampling neighbors.
  const column = style % 4;
  const row = Math.floor(style / 4);
  const cellLeft = Math.round((column * png.width) / 4);
  const cellRight = Math.round(((column + 1) * png.width) / 4);
  const cellTop = Math.round((row * png.height) / 2);
  const cellBottom = Math.round(((row + 1) * png.height) / 2);
  let left = cellRight,
    right = cellLeft,
    top = cellBottom,
    bottom = cellTop;
  for (let y = cellTop; y < cellBottom; y++) {
    for (let x = cellLeft; x < cellRight; x++) {
      if (png.data[(y * png.width + x) * 4 + 3] < 48) continue;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  }
  assert.ok(
    right - left > 150 && bottom - top > 100,
    `Front-facing hair ${style}: empty cell`,
  );
  left = Math.max(cellLeft, left - 2);
  top = Math.max(cellTop, top - 2);
  right = Math.min(cellRight, right + 2);
  bottom = Math.min(cellBottom, bottom + 2);
  return [left, top, right - left, bottom - top];
}

const necks = poses.map((pose, poseIndex) =>
  bodyTypeNames.flatMap((body, bodyType) =>
    buildNames.map((build, buildIndex) =>
      outfits.map((outfit, outfitIndex) =>
        neckSocket(
          kitBody(outfitIndex, buildIndex, poseIndex, bodyType),
          `${pose.name}/${body}/${build}/${outfit.name}`,
        ),
      ),
    ),
  ),
);
for (const [pose, definition] of poses.entries()) {
  for (const [face, name] of faceNames.entries())
    validateSprite(kitFace(face, pose), `${definition.name}/${name}`);
  for (const [style, name] of hairStyles.slice(0, -1).entries())
    validateSprite(kitHair(style, pose), `${definition.name}/${name}`);
}
const frontCrops = hairStyles
  .slice(0, -1)
  .map((_, style) => frontHairCrop(style));
const generated = JSON.stringify({ necks, frontCrops }) + "\n";
const output = path.resolve(
  __dirname,
  "../src/features/profile/avatar-sockets.json",
);
if (process.argv.includes("--write")) fs.writeFileSync(output, generated);
else
  assert.equal(
    fs.readFileSync(output, "utf8").trim(),
    generated.trim(),
    "Avatar sockets changed. Run npm run avatar:prepare and review the fit sheets.",
  );
console.log(
  `Verified ${necks.flat(2).length} body frames, ${poses.length * faceNames.length} face frames and ${poses.length * frontCrops.length} hair frames.`,
);
