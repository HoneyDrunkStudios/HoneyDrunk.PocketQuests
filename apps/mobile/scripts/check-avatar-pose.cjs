const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFileSync, readdirSync } = require("node:fs");
const { join } = require("node:path");
const { PNG } = require("pngjs");
const { loadAvatarModules } = require("./avatar-modules.cjs");
const { createPixelReader, luminance, opaque } = require("./avatar-pixels.cjs");

const app = loadAvatarModules((filename) => filename);
const { poseTemplates } = app("./src/features/profile/avatar-matched-data");
const { avatarPoseSlots } = app("./src/features/profile/avatar-pose-slots");
const {
  poseAnatomy,
  poseGlassesFit,
  poseHairFit,
  posePartLayers,
  poseScarfFit,
  poseTemplateFor,
} = app("./src/features/profile/avatar-pose-template");
const { creatorAvatarFrame, fullAvatarFrame, scarfMasks } = app(
  "./src/features/profile/avatar-fit",
);
const {
  decodeAvatar,
  eyeShapes,
  eyeColors,
  hairStyles,
  hairColors,
  jawShapes,
  skinTones,
} = app("./src/features/profile/avatar-look");

const { sampler } = createPixelReader();
const range = (values) => [...values.keys()];
const inFrame = ([left, top, right, bottom], [x, y, w, h]) =>
  left >= x && top >= y && right <= x + w && bottom <= y + h;
const assetRoot = join(__dirname, "../assets/avatar");
const manifests = readdirSync(assetRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name.startsWith("matched-"))
  .map((entry) => {
    const folder = join(assetRoot, entry.name);
    const manifest = JSON.parse(readFileSync(join(folder, "template.json")));
    const bytes = readFileSync(join(folder, manifest.source.file));
    const { width, height } = PNG.sync.read(bytes);
    assert.deepEqual([width, height], manifest.source.dimensions);
    assert.equal(
      createHash("sha256").update(bytes).digest("hex"),
      manifest.source.sha256,
    );
    return manifest;
  });

assert.ok(manifests.length > 0);
assert.deepEqual(
  poseTemplates.map((t) => t.id).sort(),
  manifests.map((m) => m.id).sort(),
);
let variants = 0;
for (const template of poseTemplates) {
  const { id, anchors } = template;
  const expect = (condition, label) => assert.ok(condition, `${id}: ${label}`);
  const look = {
    ...decodeAvatar("v7:27604630010001:00000"),
    ...template.match,
  };
  assert.equal(poseTemplateFor(look, look.pose), template);
  expect(
    poseTemplateFor(look, (look.pose + 1) % 3) !== template,
    "other pose must not use this geometry",
  );
  const manifest = manifests.find((m) => m.id === id);
  assert.deepEqual(template.match, manifest.match);
  assert.equal(template.version, manifest.version);
  assert.deepEqual(template.hairWraps, manifest.hairWraps ?? {});
  const { scaleX, centerX, verticalAnchors } = manifest.source;
  for (const { anchors: required } of Object.values(avatarPoseSlots)) {
    for (const name of required) {
      const [rawX, rawY] = manifest.anchors[name];
      const upper = verticalAnchors.findIndex(([y], i) => i > 0 && y >= rawY);
      expect(upper > 0, `anchor ${name} is outside source rig`);
      const [[srcA, rigA], [srcB, rigB]] = verticalAnchors.slice(
        upper - 1,
        upper + 1,
      );
      const expected = [
        200 + (rawX - centerX) * scaleX,
        rigA + ((rawY - srcA) * (rigB - rigA)) / (srcB - srcA),
      ];
      expect(
        anchors[name].every((v, i) => Math.abs(v - expected[i]) < 0.001),
        `anchor ${name} needs a rebuild`,
      );
    }
  }

  const { wardrobe } = posePartLayers(template, look.skin);
  const slots = wardrobe.map(({ slot }) => slot);
  assert.deepEqual(
    slots,
    [...manifest.garments]
      .sort((a, b) => a.order - b.order)
      .map((part) => part.slot),
  );
  expect(new Set(slots).size === slots.length, "unique default garments");
  const wardrobePixels = wardrobe.map(({ sprite }) => sampler(sprite));
  for (const { bounds } of wardrobePixels)
    expect(inFrame(bounds, fullAvatarFrame), "garment leaves full frame");
  expect(
    wardrobePixels.some(({ bounds }) => bounds[3] > 774),
    "boots reach the sole line",
  );

  // Substitute one garment and add a two-sided item without moving any other
  // slot. Production callers use the same resolver for future authored parts.
  const replacement = wardrobe[0].sprite;
  const twoSided = [
    { side: "rear", sprite: replacement, pin: [2, 3] },
    { side: "front", sprite: replacement, pin: [4, 6] },
  ];
  const testPart = { ...replacement };
  const withParts = posePartLayers(template, 2, [
    { slot: "shirt", sprite: testPart },
    { slot: "nose", skinSprites: skinTones.map(() => replacement) },
    { slot: "earrings", anchor: "rightEar", layers: twoSided },
  ]);
  for (const { slot, sprite } of wardrobe) {
    assert.equal(
      withParts.wardrobe.find((part) => part.slot === slot).sprite,
      slot === "shirt" ? testPart : sprite,
    );
  }
  assert.equal(withParts.features[0], replacement);
  assert.deepEqual(withParts.rear[0].placement.slice(0, 2), [
    anchors.rightEar[0] - 2,
    anchors.rightEar[1] - 3,
  ]);
  assert.deepEqual(withParts.front[0].placement.slice(0, 2), [
    anchors.rightEar[0] - 4,
    anchors.rightEar[1] - 6,
  ]);

  const { left, right } = poseGlassesFit(template);
  assert.deepEqual(left, anchors.leftEye);
  assert.deepEqual(right, anchors.rightEye);
  const scarf = sampler(poseScarfFit(template), scarfMasks.front);
  const [nx, ny] = anchors.neck;
  expect(
    opaque(scarf.pixel(nx, ny + 9)),
    "scarf front leaves a gap across the throat",
  );

  for (const skin of range(skinTones)) {
    const { arms } = poseAnatomy(template, { ...look, skin });
    expect(
      inFrame(sampler(arms).bounds, fullAvatarFrame),
      "arms leave full frame",
    );
    const headShapes = new Set();
    for (const jaw of range(jawShapes)) {
      const { head } = poseAnatomy(template, { ...look, skin, jaw });
      const shape = sampler(head);
      headShapes.add(shape.bounds.join(",") + head.region.join(","));
      expect(
        inFrame(shape.bounds, creatorAvatarFrame),
        `head clipped for skin ${skin}, jaw ${jaw}`,
      );
      const [cx, cy] = anchors.chin;
      for (let y = cy - 5; y < ny + 14; y++) {
        const step = Math.min(1, Math.max(0, (y - cy) / (ny - cy)));
        const x = cx + (nx - cx) * step;
        for (const dx of [-10, 0, 10]) {
          expect(
            opaque(shape.pixel(x + dx, y)),
            `head to neck gap for skin ${skin}, jaw ${jaw}, y ${y}`,
          );
        }
      }
      variants++;
    }
    expect(
      headShapes.size === jawShapes.length,
      "all jaw choices must have their own bake",
    );
  }

  const sampleAtNeck = (skin) =>
    sampler(poseAnatomy(template, { ...look, skin }).head).pixel(nx, ny + 5);
  expect(
    luminance(sampleAtNeck(0)) >
      luminance(sampleAtNeck(skinTones.length - 1)) + 38,
    "skin pigments must visibly differ",
  );
  for (const eyeShape of range(eyeShapes)) {
    const natural = sampler(
      poseAnatomy(template, { ...look, eyeShape, eyeColor: 0 }).eyes,
    );
    for (const eyeColor of range(eyeColors)) {
      const { eyes } = poseAnatomy(template, {
        ...look,
        eyeShape,
        eyeColor,
        skin: 0,
      });
      assert.equal(
        eyes,
        poseAnatomy(template, {
          ...look,
          eyeShape,
          eyeColor,
          skin: skinTones.length - 1,
        }).eyes,
      );
      const pigment = sampler(eyes);
      let stableWhites = 0;
      let changed = 0;
      for (const [ex, ey] of [left, right]) {
        for (let x = ex - 9; x < ex + 9; x += 0.6) {
          for (let y = ey - 7; y < ey + 7; y += 0.6) {
            const a = natural.pixel(x, y),
              b = pigment.pixel(x, y);
            assert.equal(a & 255, b & 255, "iris color changed the aperture");
            if (opaque(a) && luminance(a) > 142 && a === b) stableWhites++;
            if (opaque(a) && a !== b) changed++;
          }
        }
      }
      expect(stableWhites >= 5, `eye shape ${eyeShape} lost its whites`);
      expect(
        eyeColor === 0 || changed >= 5,
        `eye color ${eyeColor} did not change iris`,
      );
      variants++;
    }
  }
  for (const hairStyle of range(hairStyles)) {
    for (const hairColor of range(hairColors)) {
      const fit = poseHairFit(
        { ...look, hairStyle, hairColor },
        look.pose,
        template,
      );
      if (!fit) {
        expect(
          hairStyle === hairStyles.length - 1,
          "only shaved omits the hair",
        );
        continue;
      }
      for (const layer of [fit.front, fit.rear].filter(Boolean)) {
        const draw = sampler(layer.sprite, layer.mask);
        const [left, top, right, bottom] = draw.bounds;
        if (inFrame(draw.bounds, creatorAvatarFrame)) continue;
        for (let y = top; y < bottom; y += 0.5) {
          for (let x = left; x < right; x += 0.5) {
            if (opaque(draw.pixel(x, y))) {
              expect(
                inFrame([x, y, x, y], creatorAvatarFrame),
                `hair ${hairStyle} leaves close-up`,
              );
            }
          }
        }
      }
      variants++;
    }
  }
}
console.log(
  `Matched poses: ${poseTemplates.length} template(s), ${variants} material and fit variants passed.`,
);
