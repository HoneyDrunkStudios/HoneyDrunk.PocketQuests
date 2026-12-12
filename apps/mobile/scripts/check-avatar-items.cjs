const assert = require("node:assert/strict");
const { loadAvatarModules } = require("./avatar-modules.cjs");
const {
  createPixelReader,
  opaque,
  maskTester,
} = require("./avatar-pixels.cjs");

const app = loadAvatarModules((filename) => filename);
const { avatarItems } = app("./src/features/profile/avatar-item-data");
const { ankleY, avatarItemAnchors, avatarItemFit, avatarItemLayers } = app(
  "./src/features/profile/avatar-item-catalog",
);
const { poseTemplateFor } = app("./src/features/profile/avatar-pose-template");
const { kitBody } = app("./src/features/profile/avatar-kit");
const { fullAvatarFrame } = app("./src/features/profile/avatar-fit");
const { facesForBody } = app("./src/features/profile/avatar-creator-choices");
const {
  bodyTypeNames,
  buildNames,
  decodeAvatar,
  outfits,
  poses,
  skinTones,
  starterAvatar,
} = app("./src/features/profile/avatar-look");

const { sampler } = createPixelReader();
const [frameX, frameY, frameW, frameH] = fullAvatarFrame;
const insideFrame = ([x, y]) =>
  x >= frameX && x <= frameX + frameW && y >= frameY && y <= frameY + frameH;
const starter = decodeAvatar(starterAvatar);

function corners(sprite) {
  const [left, top, right, bottom] = sampler(sprite).bounds;
  const points = [
    [left, top],
    [right, top],
    [right, bottom],
    [left, bottom],
  ];
  if (!sprite.rotation) return points;
  const [angle, x, y] = sprite.rotation;
  const radians = (angle * Math.PI) / 180;
  return points.map(([px, py]) => [
    x + (px - x) * Math.cos(radians) - (py - y) * Math.sin(radians),
    y + (px - x) * Math.sin(radians) + (py - y) * Math.cos(radians),
  ]);
}

for (const item of avatarItems) {
  const fitKeys = new Set();
  const checked = new Set();
  for (const pose of poses.keys()) {
    for (const bodyType of bodyTypeNames.keys()) {
      for (const build of buildNames.keys()) {
        for (const outfit of outfits.keys()) {
          for (const face of facesForBody(bodyType)) {
            const look = { ...starter, pose, bodyType, build, outfit, face };
            const template = poseTemplateFor(look, pose);
            const headFit = item.slot === "nose" || item.slot === "earrings";
            const key =
              template?.id ??
              [pose, bodyType, build, outfit, headFit ? face : ""].join(":");
            if (checked.has(key)) continue;
            checked.add(key);
            const label = `${item.id} on ${key}`;
            const anchors = avatarItemAnchors(look, pose, template);
            const parts = avatarItemFit(item, look, pose, anchors, template);
            if (!parts) continue;
            fitKeys.add(key);

            const allSkins = parts.some((part) => "skinSprites" in part)
              ? [...skinTones.keys()]
              : [look.skin];
            for (const skin of allSkins) {
              const layers = avatarItemLayers(
                { ...look, skin },
                pose,
                template,
                ["missing-id", item.id, item.id],
              );
              const pinned = parts.filter((part) => "layers" in part);
              const attachments = [
                ...layers.rear,
                ...layers.underArms,
                ...layers.front,
              ];
              assert.equal(
                attachments.length,
                pinned.reduce((total, part) => total + part.layers.length, 0),
                label,
              );
              for (const sprite of [...attachments, ...layers.features]) {
                assert.ok(
                  corners(sprite).every(insideFrame),
                  `${label}: artwork outside full frame`,
                );
              }
              for (const part of parts) {
                if ("sprite" in part) {
                  if (item.trouserDye) {
                    assert.equal(layers.trousers.dye, item.trouserDye, label);
                    assert.deepEqual(
                      layers.trousers.sprite,
                      kitBody(outfit, build, pose, bodyType),
                      label,
                    );
                    const inside = maskTester(layers.trousers.path);
                    for (let x = 40; x < 360; x += 2) {
                      assert.equal(inside(x, 350), false, label);
                      assert.equal(inside(x, 608), true, label);
                      assert.equal(inside(x, ankleY + 1), false, label);
                    }
                    continue;
                  }
                  if (item.footwear !== undefined) {
                    assert.deepEqual(layers.footwear, part.sprite, label);
                    const body = template
                      ? layers.wardrobe.map(({ sprite }) => sampler(sprite))
                      : [sampler(kitBody(outfit, build, pose, bodyType))];
                    const boots = sampler(part.sprite);
                    assert.ok(corners(part.sprite).every(insideFrame), label);
                    // Each ankle must overlap its cuff on the actual alpha mask.
                    let runs = 0,
                      width = 0,
                      overlap = 0;
                    for (let x = 0; x < 400; x++) {
                      if (opaque(boots.pixel(x, ankleY + 1))) {
                        width++;
                        if (
                          body.some((layer) => opaque(layer.pixel(x, ankleY)))
                        )
                          overlap++;
                      } else {
                        if (width > 8) {
                          assert.ok(
                            overlap >= width * 0.7,
                            label +
                              " disconnected ankle " +
                              overlap +
                              "/" +
                              width,
                          );
                          runs++;
                        }
                        width = overlap = 0;
                      }
                    }
                    assert.equal(runs, 2, label);
                    continue;
                  }
                  const equipped = layers.wardrobe.find(
                    ({ slot }) => slot === part.slot,
                  );
                  assert.equal(
                    equipped?.sprite,
                    part.sprite,
                    `${label}: garment must replace its own slot`,
                  );
                  assert.ok(
                    corners(equipped.sprite).every(insideFrame),
                    `${label}: garment outside full frame`,
                  );
                }
                if ("skinSprites" in part)
                  assert.ok(
                    layers.features.includes(part.skinSprites[skin]),
                    label,
                  );
              }
              if (pinned.some(({ anchor }) => anchor === "beltLeft")) {
                const [x, y] = anchors.beltLeft;
                const body = template
                  ? layers.wardrobe.map(({ sprite }) => sampler(sprite))
                  : [sampler(kitBody(outfit, build, pose, bodyType))];
                assert.ok(
                  body.some((sprite) => opaque(sprite.pixel(x, y))),
                  `${label}: left belt pin floats outside the outfit`,
                );
              }
            }
          }
        }
      }
    }
  }
  assert.ok(fitKeys.size > 0, `${item.id} has no compatible rig`);
  if (item.id === "trail-sword")
    assert.equal(
      fitKeys.size,
      checked.size,
      "The reusable sword must fit every body rig",
    );
  console.log(
    `${item.id}: ${fitKeys.size} compatible body and outfit fits checked.`,
  );
}
