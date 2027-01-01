const { mkdirSync, writeFileSync } = require("node:fs");
const { resolve, dirname } = require("node:path");
const Module = require("node:module");
const { loadAvatarModules } = require("./avatar-modules.cjs");
const {
  createPixelReader,
  opaque,
  channels,
  luminance,
  maskTester,
} = require("./avatar-pixels.cjs");

const app = loadAvatarModules((filename) => filename);
const load = Module._load;
Module._load = function (name, ...args) {
  if (name === "react-native-svg") return {};
  return load.call(this, name, ...args);
};
const { glassesFit } = app("./src/features/profile/avatar-glasses.tsx");
Module._load = load;
const {
  creatorAvatarFrame,
  fittedGear,
  headRegistration,
  innerCurls,
  fittedNeck,
  fittedScarf,
  fittedScarfLining,
  fullAvatarFrame,
  fullAvatarScale,
  hairLayerMasks,
  jawBodyMask,
  scarfMasks,
} = app("./src/features/profile/avatar-fit.ts");
const { avatarRig, kitBody } = app("./src/features/profile/avatar-kit.ts");
const { facesForBody } = app(
  "./src/features/profile/avatar-creator-choices.ts",
);
const { bodySkinSprite, eyeballSprite, faceSprite, faceEyeSprite, hairSprite } =
  app("./src/features/profile/avatar-materials.ts");
const {
  accessories,
  bodyTypeNames,
  buildNames,
  decodeAvatar,
  encodeAvatar,
  eyeShapes,
  eyeColors,
  frontPose,
  hairColors,
  hairStyles,
  jawShapes,
  outfits,
  poses,
  relaxedPose,
  scarfColors,
  skinTones,
  starterAvatar,
} = app("./src/features/profile/avatar-look.ts");

const starter = decodeAvatar(starterAvatar);
const base = { ...starter, face: facesForBody(starter.bodyType)[0] };
const { sampler } = createPixelReader();
const { cranialCenterX, soleY } = avatarRig;
const chinY = avatarRig.chinY + avatarRig.headSeat;
const report = { checks: {}, issues: [] };

function check(rule, look, ok, evidence) {
  report.checks[rule] = (report.checks[rule] ?? 0) + 1;
  if (!ok) report.issues.push({ rule, code: encodeAvatar(look), evidence });
}

const indexes = (values) => values.keys();
const box = ([x, y, w, h]) => [x, y, x + w, y + h];
const contains = (outer, inner, gap = 0) =>
  inner[0] >= outer[0] + gap &&
  inner[1] >= outer[1] + gap &&
  inner[2] <= outer[2] - gap &&
  inner[3] <= outer[3] - gap;
const round = (n) => Math.round(n * 10) / 10;
const headFrame = box(creatorAvatarFrame);
const fullFrame = box(fullAvatarFrame);
function fullBounds(bounds, look) {
  const scale = fullAvatarScale(look.build);
  return bounds.map((n, i) => {
    const anchor = i % 2 === 0 ? cranialCenterX : soleY;
    return anchor + (n - anchor) * scale;
  });
}
function frameCheck(rule, look, layer, frame) {
  const bounds =
    frame === fullFrame ? fullBounds(layer.bounds, look) : layer.bounds;
  check(rule, look, contains(frame, bounds, 2), {
    bounds: bounds.map(round),
    frame,
  });
}
function row(layer, y, left = 155, right = 245) {
  const points = [];
  for (let x = left; x <= right; x++) {
    if (opaque(layer.pixel(x, y))) points.push(x);
  }
  return points;
}

// Find background islands enclosed by the visible face, body and scarf.
// A coverage percentage can pass even with a bright hole next to the jaw.
function enclosedScarfPixels(head, body, onBody, scarf, rear, lining) {
  const width = 101;
  const height = 56;
  const top = chinY - 23;
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++) {
    const x = 150 + (i % width);
    const y = top + Math.floor(i / width);
    mask[i] = Number(
      opaque(head.pixel(x, y)) ||
        (onBody(x, y) && opaque(body.pixel(x, y))) ||
        opaque(scarf.pixel(x, y)) ||
        opaque(rear.pixel(x, y)) ||
        opaque(lining.pixel(x, y)),
    );
  }
  const queue = [];
  const visit = (i) => {
    if (mask[i] !== 0) return;
    mask[i] = 2;
    queue.push(i);
  };
  for (let x = 0; x < width; x++) {
    visit(x);
    visit((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    visit(y * width);
    visit(y * width + width - 1);
  }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    if (i % width > 0) visit(i - 1);
    if (i % width < width - 1) visit(i + 1);
    visit(i - width);
    visit(i + width);
  }
  let exposed = 0;
  for (let i = 0; i < mask.length; i++) {
    const y = top + Math.floor(i / width);
    if (mask[i] === 0 && y >= chinY - 12 && y <= chinY + 18) exposed++;
  }
  return exposed;
}

// These four corners and the bridge are independent of glasses color and
// surrounding hair. Extra eye shapes are checked at the same pupil sockets.
function pupilSamples({ left, right }) {
  return [left, right].flatMap(([x, y]) => [
    [x, y],
    [x - 1, y],
    [x + 1, y],
    [x, y - 1],
    [x, y + 1],
  ]);
}

function eyeMaterialCheck(look, fit) {
  const { face, pose } = look;
  for (const eyeShape of indexes(eyeShapes)) {
    const pigments = eyeColors.map((_, color) =>
      sampler(eyeballSprite(face, pose, eyeShape, color)),
    );
    const underlay = [0, skinTones.length - 1].map((skin) =>
      sampler(
        faceEyeSprite(face, pose, skin, eyeShape) ??
          faceSprite(face, pose, skin),
      ),
    );
    let whites = Infinity;
    let colorShift = 0;
    let irisChange = 0;
    for (const [cx, cy] of [fit.left, fit.right]) {
      let samples = 0;
      for (let dx = -7; dx <= 7; dx += 0.25) {
        for (let dy = -2.5; dy <= 3; dy += 0.25) {
          const [x, y] = [cx + dx, cy + dy];
          const original = pigments[0].pixel(x, y);
          const blue = pigments[5].pixel(x, y);
          const color = channels(original);
          if (
            Math.abs(dx) <= 2.5 &&
            (original & 255) >= 210 &&
            (blue & 255) >= 210
          )
            irisChange = Math.max(
              irisChange,
              ...color.map((n, i) => Math.abs(n - channels(blue)[i])),
            );
          // Avoid the limbus, where the iris feathers into the white. The
          // actual whites are neutral and identical in every iris palette.
          if (
            Math.abs(dx) < 2.6 ||
            (original & 255) < 150 ||
            Math.max(...color) - Math.min(...color) > 17 ||
            luminance(original) < 120 ||
            !pigments.every((layer) => layer.pixel(x, y) === original)
          )
            continue;
          samples++;
          const [light, dark] = underlay.map((layer) =>
            channels(layer.pixel(x, y)),
          );
          const showThrough = 1 - (original & 255) / 255;
          colorShift = Math.max(
            colorShift,
            ...light.map((n, i) => Math.abs(n - dark[i]) * showThrough),
          );
        }
      }
      whites = Math.min(whites, samples);
    }
    check(
      "eye whites stay independent of skin and iris color",
      { ...look, eyeShape },
      whites >= 2 && colorShift <= 6,
      { whiteSamplesPerEye: whites, visibleToneShift: round(colorShift) },
    );
    check(
      "iris color changes pigment",
      { ...look, eyeShape, eyeColor: 5 },
      irisChange >= 16,
      { maxChannelChange: irisChange },
    );
  }
}

// The same face and hair registration is reused across outfit, build, and
// backdrop. Walk the dimensions that actually meet instead of rendering
// millions of identical seams on different backgrounds.
for (const pose of indexes(poses)) {
  const hairSamples = [];
  for (const hairStyle of indexes(hairStyles)) {
    let original;
    for (const hairColor of indexes(hairColors)) {
      const sprite = hairSprite(hairStyle, pose, hairColor);
      if (!sprite) continue;
      const look = { ...base, pose, hairStyle, hairColor };
      const masks = hairLayerMasks(sprite, pose, hairStyle);
      const front = sampler(sprite, masks.front);
      const rear = masks.rear && sampler(sprite, masks.rear);
      if (hairStyle === 1 && pose !== frontPose) {
        const curls = sampler(innerCurls(sprite), masks.rear);
        frameCheck("inner curls in creator frame", look, curls, headFrame);
        if (hairColor === 0) {
          // A thin crescent of sky used to show between the curls and a
          // tapered jaw, especially at the far cheek in three-quarter view.
          for (const bodyType of indexes(bodyTypeNames))
            for (const face of facesForBody(bodyType)) {
              const tapered = sampler(faceSprite(face, pose, 0, 1));
              let daylight = 0;
              for (let y = chinY - 18; y <= chinY - 10; y++) {
                const jaw = row(tapered, y);
                for (const edge of [jaw[0] - 1, jaw.at(-1) + 1]) {
                  if (
                    !opaque(curls.pixel(edge, y)) &&
                    !opaque(rear.pixel(edge, y))
                  )
                    daylight++;
                }
              }
              check(
                "curls meet the tapered jaw",
                { ...look, face, bodyType, jaw: 1 },
                daylight <= 1,
                { daylight },
              );
            }
        }
      }
      const raw = masks.rear ? sampler(sprite) : front;
      frameCheck("hair in creator frame", look, raw, headFrame);
      let seam = 0,
        geometry = 0,
        light = 0,
        count = 0;
      for (let y = Math.ceil(raw.bounds[1]); y <= raw.bounds[3]; y++) {
        for (let x = Math.ceil(raw.bounds[0]); x <= raw.bounds[2]; x++) {
          const a = raw.pixel(x, y);
          if (original && (a & 255) !== (original.pixel(x, y) & 255))
            geometry++;
          if (!opaque(a)) continue;
          if (rear && !opaque(front.pixel(x, y)) && !opaque(rear.pixel(x, y)))
            seam++;
          light += luminance(a);
          count++;
        }
      }
      check(
        "hair palette preserves shape",
        look,
        geometry === 0 &&
          (!original || raw.bounds.every((n, i) => n === original.bounds[i])),
        { changedPixels: geometry },
      );
      // Subpixel seam rounding can affect an isolated sample. A split or
      // double-rendered strip affects multiple points along the seam.
      check("hair masks have no gap", look, seam <= 2, { missingPixels: seam });
      if (!original) original = raw;
      if (hairColor === 0)
        hairSamples[hairStyle] = { front, light: light / count };
      if (hairColor === 2 || hairColor === 3)
        check(
          "light hair palette",
          look,
          light / count >= hairSamples[hairStyle].light + 24,
          {
            meanLuminance: round(light / count),
            original: round(hairSamples[hairStyle].light),
          },
        );
    }
  }

  for (const bodyType of indexes(bodyTypeNames)) {
    const eyePigments = new Map();
    const previousSkinLight = new Map();
    for (const face of facesForBody(bodyType)) {
      const fit = glassesFit(face, pose);
      eyeMaterialCheck({ ...base, bodyType, face, pose }, fit);
      const pupils = pupilSamples(fit);
      const lensBox = [
        fit.left[0] - fit.radius - 7,
        Math.min(fit.left[1], fit.right[1]) - fit.radius - 1,
        fit.right[0] + fit.radius + 7,
        Math.max(fit.left[1], fit.right[1]) + fit.radius + 1,
      ];
      check(
        "glasses in creator frame",
        { ...base, bodyType, face, pose, accessory: 4 },
        contains(headFrame, lensBox, 2),
        { bounds: lensBox.map(round) },
      );
      for (const [hairStyle, hair] of hairSamples.entries()) {
        if (!hair) continue;
        const blocked = pupils.filter(([x, y]) =>
          opaque(hair.front.pixel(x, y)),
        ).length;
        check(
          "hair clears pupils",
          { ...base, bodyType, face, pose, hairStyle, accessory: 4 },
          blocked === 0,
          { blockedPupilSamples: blocked },
        );
      }
    }

    for (const skin of indexes(skinTones)) {
      const heads = facesForBody(bodyType).flatMap((face) =>
        [...indexes(jawShapes)].map((jaw) => {
          const look = { ...base, pose, bodyType, face, jaw, skin };
          const head = sampler(faceSprite(face, pose, skin, jaw));
          frameCheck("face in creator frame", look, head, headFrame);
          if (jaw !== 0) {
            // Compare with this same painted face. The angle should move
            // without stretching the chin tip or the upper cheek.
            const original = sampler(faceSprite(face, pose, skin));
            const change = (y) => row(head, y).length - row(original, y).length;
            const angle = change(chinY - 12);
            const tip = change(chinY - 3);
            const cheek = change(chinY - 27);
            if (jaw === 2) {
              const upper = change(chinY - 20);
              check(
                "square jaw leaves the sides below the ears intact",
                look,
                Math.abs(upper) <= 1 && angle <= 3,
                { upper, angle },
              );
            }
            check(
              "jaw edit stays at the angle",
              look,
              cheek === 0 &&
                Math.abs(tip) <= 1 &&
                Math.abs(angle) <= 7 &&
                (jaw === 1 ? angle < 0 : angle > 0),
              { cheek, angle, tip },
            );
          }
          const height = head.bounds[3] - head.bounds[1];
          check("adult head proportions", look, height >= 76 && height <= 104, {
            headHeight: round(height),
            rigHeadHeight: avatarRig.chinY - avatarRig.crownY,
          });
          const fit = glassesFit(face, pose);
          const pupils = pupilSamples(fit);
          const uncovered = pupils.filter(
            ([x, y]) => !opaque(head.pixel(x, y)),
          ).length;
          check("eyes on face", { ...look, accessory: 4 }, uncovered === 0, {
            uncoveredPupilSamples: uncovered,
          });
          for (const eyeShape of indexes(eyeShapes)) {
            const eyeSprite = faceEyeSprite(face, pose, skin, eyeShape);
            const eyes = eyeSprite ? sampler(eyeSprite) : head;
            const colors = [fit.left, fit.right].flatMap(([x, y]) =>
              channels(eyes.pixel(x, y)),
            );
            const key = `${face}:${jaw}:${eyeShape}`;
            const reference = eyePigments.get(key) ?? colors;
            const change = Math.max(
              ...colors.map((n, i) => Math.abs(n - reference[i])),
            );
            eyePigments.set(key, reference);
            check(
              "skin palette leaves pupils unchanged",
              { ...look, eyeShape },
              change <= 3,
              { maxChannelChange: change },
            );
            if (!eyeSprite) continue;
            frameCheck(
              "eye patch in creator frame",
              { ...look, eyeShape },
              eyes,
              headFrame,
            );
            const missing = [fit.left, fit.right].filter(
              ([x, y]) => !opaque(eyes.pixel(x, y)),
            ).length;
            let spill = 0;
            for (let y = Math.ceil(eyes.bounds[1]); y <= eyes.bounds[3]; y++) {
              for (
                let x = Math.ceil(eyes.bounds[0]);
                x <= eyes.bounds[2];
                x++
              ) {
                if (opaque(eyes.pixel(x, y)) && !opaque(head.pixel(x, y)))
                  spill++;
              }
            }
            check(
              "eye patch fit",
              { ...look, eyeShape, accessory: 4 },
              missing === 0 && spill <= 2,
              { missingPupils: missing, pixelsOutsideFace: spill },
            );
          }
          const skinKey = `face:${face}:${jaw}`;
          const cheeks = [190, 195, 200, 205, 210].map((x) =>
            head.pixel(x, chinY - 31),
          );
          const light =
            cheeks.reduce((sum, pixel) => sum + luminance(pixel), 0) /
            cheeks.length;
          const previous = previousSkinLight.get(skinKey);
          if (previous !== undefined)
            check(
              "face pigments remain distinct",
              look,
              previous - light >= 3,
              { previous: round(previous), current: round(light) },
            );
          previousSkinLight.set(skinKey, light);
          return { face, jaw, head };
        }),
      );

      for (const build of indexes(buildNames)) {
        for (const outfit of indexes(outfits)) {
          const look = {
            ...base,
            bodyType,
            pose,
            build,
            outfit,
            skin,
            face: facesForBody(bodyType)[0],
          };
          const body = sampler(kitBody(outfit, build, pose, bodyType));
          const neckSkin = sampler(
            bodySkinSprite(skin, outfit, build, pose, bodyType),
          );
          const neck = fittedNeck(look, pose);
          const seat = headRegistration(look, pose);
          const localX = (x) => (x - seat.x) / seat.scale;
          const localY = (y) => (y - seat.y) / seat.scale;
          const scarfSprite = fittedScarf(look, pose);
          const scarf = sampler(scarfSprite, scarfMasks.front);
          const rear = skin === 0 && sampler(scarfSprite, scarfMasks.rear);
          const lining = skin === 0 && sampler(fittedScarfLining(scarfSprite));
          const neckRows = Array.from({ length: 35 }, (_, index) =>
            row(neckSkin, chinY - 17 + index),
          );
          if (skin === 0) {
            if (pose === relaxedPose && bodyType === 0 && outfit === 0) {
              let dyedLining = 0;
              for (let y = chinY + 1; y <= chinY + 32; y++) {
                for (
                  let x = cranialCenterX + 13;
                  x <= cranialCenterX + 60;
                  x++
                ) {
                  const original = body.pixel(x, y);
                  if (!opaque(original) || !opaque(neckSkin.pixel(x, y)))
                    continue;
                  const [r, , b] = channels(original);
                  if (r <= 120 && r - b <= 20) dyedLining++;
                }
              }
              // Dark neutral cowl pixels on the viewer's right are cloth.
              // Allow the few blended pixels at the rasterized paint edge.
              check(
                "relaxed tunic collar keeps its lining pigment",
                look,
                dyedLining <= 8,
                { dyedLiningPixels: dyedLining },
              );
              const throat = [chinY + 5, chinY + 10, chinY + 15].map((y) =>
                row(neckSkin, y),
              );
              const widths = throat.map((points) => points.length);
              const centers = throat.map(
                (points) => (points[0] + points.at(-1)) / 2,
              );
              const drift = Math.max(...centers) - Math.min(...centers);
              check(
                "relaxed tunic neck keeps its width and seat",
                look,
                Math.min(...widths) >= 32 && drift <= 8,
                { widths, centerDrift: round(drift) },
              );
            }
            const cloth = sampler(scarfSprite);
            frameCheck("body in full frame", look, body, fullFrame);
            check(
              "body stands on floor",
              look,
              Math.abs(body.bounds[3] - soleY) <= 5,
              { sole: round(body.bounds[3]), expected: soleY },
            );
            frameCheck(
              "scarf in creator frame",
              { ...look, accessory: 5 },
              scarf,
              headFrame,
            );
            let splitErrors = 0,
              detached = 0;
            for (
              let y = Math.ceil(scarf.bounds[1]);
              y <= scarf.bounds[3];
              y++
            ) {
              for (
                let x = Math.ceil(scarf.bounds[0]);
                x <= scarf.bounds[2];
                x++
              ) {
                const front = opaque(scarf.pixel(x, y)),
                  back = opaque(rear.pixel(x, y));
                if (
                  Number(front) + Number(back) !==
                  Number(opaque(cloth.pixel(x, y)))
                )
                  splitErrors++;
                if (front && y > chinY + 12 && !opaque(body.pixel(x, y)))
                  detached++;
              }
            }
            check(
              "scarf mask partition",
              { ...look, accessory: 5 },
              splitErrors <= 2,
              { missingOrDuplicatedPixels: splitErrors },
            );
            check(
              "scarf rests against torso",
              { ...look, accessory: 5 },
              detached <= 20,
              { unsupportedFrontClothPixels: detached },
            );
            for (let accessory = 1; accessory <= 3; accessory++) {
              const gearLook = { ...look, accessory };
              const { sprite, mask } = fittedGear(gearLook);
              const gear = sampler(sprite, mask);
              frameCheck("gear in full frame", gearLook, gear, fullFrame);
              let inside = 0,
                count = 0;
              for (
                let y = Math.ceil(gear.bounds[1]);
                y < gear.bounds[3];
                y += 4
              ) {
                for (
                  let x = Math.ceil(gear.bounds[0]);
                  x < gear.bounds[2];
                  x += 4
                ) {
                  if (!opaque(gear.pixel(x, y))) continue;
                  count++;
                  if (opaque(body.pixel(x, y))) inside++;
                }
              }
              check(
                "gear attaches to torso",
                gearLook,
                inside / count >= (accessory === 3 ? 0.25 : 0.8),
                { overlap: round(inside / count) },
              );
            }
          }
          frameCheck("skin in full frame", look, neckSkin, fullFrame);
          for (const { face, jaw, head: paintedHead } of heads) {
            const fitted = { ...look, face, jaw };
            const head = {
              bounds: paintedHead.bounds.map(
                (n, i) => n * seat.scale + (i % 2 === 0 ? seat.x : seat.y),
              ),
              pixel: (x, y) => paintedHead.pixel(localX(x), localY(y)),
            };
            frameCheck("seated head in creator frame", fitted, head, headFrame);
            const onBody = maskTester(jawBodyMask(fitted, pose));
            let gap = 0,
              protrusion = 0,
              rearProjection = 0,
              overlap = 0,
              visibleNeck = 0,
              scarfCoverage = 0;
            for (let y = chinY - 17; y <= chinY + 17; y++) {
              const headRow = row(head, y);
              for (const x of neckRows[y - chinY + 17]) {
                if (!onBody(x, y)) continue;
                const onHead = opaque(head.pixel(x, y));
                if (y <= chinY && onHead) overlap++;
                if (y <= chinY - 6 && !onHead && headRow.length) {
                  const beyondRearJaw = x - headRow.at(-1);
                  // The turned neck is visible behind the rear jaw near the
                  // chin. Keep the upper edge and forward jaw clear, and
                  // bound how far the rear throat can project at the join.
                  if (
                    pose !== frontPose &&
                    y >= chinY - 10 &&
                    beyondRearJaw > 2
                  ) {
                    rearProjection = Math.max(rearProjection, beyondRearJaw);
                  } else if (x < headRow[0] - 2 || beyondRearJaw > 2) {
                    protrusion++;
                  }
                }
                if (y >= chinY + 3 && y <= neck.y + 17 && !onHead) {
                  visibleNeck++;
                  if (opaque(scarf.pixel(x, y))) scarfCoverage++;
                }
              }
              if (y >= chinY - 5 && y <= chinY + 5) {
                const central = [
                  cranialCenterX - 4,
                  cranialCenterX,
                  cranialCenterX + 4,
                ];
                if (
                  !central.some(
                    (x) =>
                      opaque(head.pixel(x, y)) ||
                      (onBody(x, y) && opaque(body.pixel(x, y))),
                  )
                )
                  gap++;
              }
            }
            check(
              "jaw joins neck",
              fitted,
              gap === 0 &&
                overlap >= 40 &&
                protrusion <= 8 &&
                rearProjection <= 14,
              {
                gapRows: gap,
                overlapPixels: overlap,
                protrudingNeckPixels: protrusion,
                rearProjection,
              },
            );
            check(
              "scarf covers neck opening",
              { ...fitted, accessory: 5 },
              visibleNeck >= 8 && scarfCoverage / visibleNeck >= 0.7,
              { coverage: round(scarfCoverage / visibleNeck), visibleNeck },
            );
            if (skin === 0) {
              const exposed = enclosedScarfPixels(
                head,
                body,
                onBody,
                scarf,
                rear,
                lining,
              );
              check(
                "no backdrop inside scarf opening",
                { ...fitted, accessory: 5 },
                exposed <= 2,
                { exposedBackdropPixels: exposed },
              );
              // A smooth throat can still shave the outside off a lapel.
              // Follow each opaque garment edge in the painted source,
              // independently of the generated neckline samples.
              for (const side of [-1, 1]) {
                const inset = [];
                for (let y = chinY + 8; y <= chinY + 12; y++) {
                  const span = row(
                    body,
                    y,
                    Math.ceil(body.bounds[0]),
                    Math.floor(body.bounds[2]),
                  );
                  const fabric = side < 0 ? span.slice(0, 6) : span.slice(-6);
                  if (
                    fabric.length === 6 &&
                    fabric.every((x) => (neckSkin.pixel(x, y) & 255) < 48)
                  )
                    inset.push(fabric.filter((x) => !onBody(x, y)).length);
                }
                if (inset.length >= 3)
                  check(
                    "collar returns to the painted shoulder",
                    fitted,
                    inset.at(-1) <= 1,
                    { side, inset },
                  );
              }
              let edges, sourceEdges;
              let largestStep = 0,
                largestUnexpectedStep = 0;
              // At the throat the outline should move smoothly. Where it
              // meets the collar, the fit must not amplify the painted fold.
              for (let y = chinY - 6; y <= chinY + 5; y++) {
                const visible = [];
                const source = [];
                for (let x = 155; x <= 245; x++) {
                  const onHead = opaque(head.pixel(x, y));
                  const painted = opaque(body.pixel(x, y));
                  if (onHead || painted) source.push(x);
                  if (onHead || (onBody(x, y) && painted)) visible.push(x);
                }
                if (!visible.length) continue;
                const pair = [visible[0], visible.at(-1)];
                const sourcePair = [source[0], source.at(-1)];
                if (edges)
                  for (const side of [0, 1]) {
                    const step = Math.abs(pair[side] - edges[side]);
                    const paintedStep =
                      y >= chinY + 2
                        ? Math.abs(sourcePair[side] - sourceEdges[side])
                        : 0;
                    largestStep = Math.max(largestStep, step);
                    largestUnexpectedStep = Math.max(
                      largestUnexpectedStep,
                      step - Math.max(5, paintedStep),
                    );
                  }
                edges = pair;
                sourceEdges = sourcePair;
              }
              check(
                "neck outline tapers smoothly",
                fitted,
                largestUnexpectedStep === 0,
                { largestStep, largestUnexpectedStep },
              );
              const ratio =
                (body.bounds[3] - head.bounds[1]) /
                (head.bounds[3] - head.bounds[1]);
              check(
                "head to body proportions",
                fitted,
                ratio >= 6.5 && ratio <= 8.5,
                { headLengths: round(ratio) },
              );
              const knot = [];
              for (let y = chinY + 15; y <= chinY + 33; y += 2) {
                for (
                  let x = Math.round(neck.center) - 7;
                  x <= neck.center + 7;
                  x += 2
                ) {
                  if (opaque(scarf.pixel(x, y)) && !opaque(head.pixel(x, y)))
                    knot.push([x, y]);
                }
              }
              for (const [hairStyle, hair] of hairSamples.entries()) {
                if (!hair) continue;
                const visible = knot.filter(
                  ([x, y]) => !opaque(hair.front.pixel(localX(x), localY(y))),
                ).length;
                check(
                  "hair leaves scarf knot visible",
                  { ...fitted, hairStyle, accessory: 5 },
                  knot.length >= 8 && visible / knot.length >= 0.55,
                  { visibleSamples: visible, knotSamples: knot.length },
                );
              }
            }

            // Compare nearby skin, rather than matching a swatch or assuming
            // the lit face and the shaded neck should have the same RGB.
            const jawPixels = [],
              neckPixels = [];
            for (const x of [neck.center - 4, neck.center, neck.center + 4]) {
              for (let y = chinY - 7; y < chinY + 10; y++) {
                const f = head.pixel(x, y);
                const n = neckSkin.pixel(x, y);
                if (y < chinY && opaque(f)) jawPixels.push(f);
                if (y >= chinY && !opaque(f) && opaque(n) && onBody(x, y))
                  neckPixels.push(n);
              }
            }
            const average = (pixels, measure) =>
              pixels.reduce((sum, px) => sum + measure(px), 0) / pixels.length;
            const undertone = (px) => {
              const [r, , b] = channels(px);
              return r - b;
            };
            const jawLight = average(jawPixels, luminance);
            const neckLight = average(neckPixels, luminance);
            if (face === heads[0].face && jaw === 0) {
              const key = `neck:${outfit}:${build}`;
              const previous = previousSkinLight.get(key);
              if (previous !== undefined)
                check(
                  "neck pigments remain distinct",
                  fitted,
                  previous - neckLight >= 3,
                  { previous: round(previous), current: round(neckLight) },
                );
              previousSkinLight.set(key, neckLight);
            }
            const lightDelta = Math.abs(jawLight - neckLight);
            const hueDelta = Math.abs(
              average(jawPixels, undertone) - average(neckPixels, undertone),
            );
            check(
              "skin seam color",
              fitted,
              lightDelta <= 52 && hueDelta <= 32,
              {
                lightDelta: round(lightDelta),
                undertoneDelta: round(hueDelta),
                jawLight: round(jawLight),
                neckLight: round(neckLight),
              },
            );
          }
        }
      }
    }
  }
}

// Count legal looks represented by the factored checks, including reward
// options. Colors of an absent accessory are not distinct appearances.
const choices = accessories.length - 3; // satchel, toolkit and cape
const accessoryLooks =
  (1 + choices) * (2 + scarfColors.length) + scarfColors.length;
report.coverage = {
  supportedLooks:
    bodyTypeNames.reduce(
      (sum, _, bodyType) => sum + facesForBody(bodyType).length,
      0,
    ) *
    poses.length *
    buildNames.length *
    outfits.length *
    jawShapes.length *
    eyeShapes.length *
    eyeColors.length *
    skinTones.length *
    ((hairStyles.length - 1) * hairColors.length + 1) *
    accessoryLooks,
  scope:
    "Creator geometry and color measurements, excluding scenery and profile badges",
};
const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== "--report"))
  throw new Error("Usage: npm run avatar:fit -- [--report <file.json>]");
if (args[1]) {
  const output = resolve(args[1]);
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
}
const totals = Object.fromEntries(
  Object.keys(report.checks).map((rule) => [rule, 0]),
);
for (const { rule } of report.issues) totals[rule]++;
for (const [rule, count] of Object.entries(report.checks))
  console.log(`${rule}: ${count - totals[rule]}/${count} passed`);
for (const issue of report.issues.slice(0, 12))
  console.error(
    `${issue.rule} [${issue.code}]: ${JSON.stringify(issue.evidence)}`,
  );
console.log(
  `${report.issues.length} findings; ${report.coverage.supportedLooks.toLocaleString("en-US")} legal looks represented by shared layer checks.`,
);
process.exitCode = report.issues.length ? 1 : 0;
