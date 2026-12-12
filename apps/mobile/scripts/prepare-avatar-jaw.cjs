const { readFileSync, writeFileSync } = require("node:fs");
const path = require("node:path");
const { loadAvatarModules } = require("./avatar-modules.cjs");
const { createPixelReader, opaque } = require("./avatar-pixels.cjs");

const app = loadAvatarModules((filename) => filename);
const { avatarRig, kitBody } = app("./src/features/profile/avatar-kit.ts");
const { faceSprite, bodySkinSprite } = app("./src/features/profile/avatar-materials.ts");
const {
  bodyTypeNames,
  buildNames,
  faceNames,
  frontPose,
  jawShapes,
  outfits,
  poses,
} = app("./src/features/profile/avatar-look.ts");
const { sampler } = createPixelReader();
const destination = path.resolve(
  __dirname,
  "../src/features/profile/avatar-jaw-sockets.json",
);
const { cranialCenterX } = avatarRig;
const chinY = avatarRig.chinY + avatarRig.headSeat;
const rows = [chinY - 21, chinY - 16, chinY - 12, chinY - 9, chinY - 6];
const faces = [0, frontPose].map((pose) =>
  faceNames.map((name, face) =>
    jawShapes.map((shape, jaw) => {
      const layer = sampler(faceSprite(face, pose, 0, jaw));
      return rows.map((y) => {
        const span = [];
        for (let x = cranialCenterX - 50; x <= cranialCenterX + 50; x++) {
          if (opaque(layer.pixel(x, y))) span.push(x);
        }
        if (span.length < 15)
          throw new Error(
            `No usable jaw at y=${y}: ${name} / ${shape} / pose ${pose}`,
          );
        return [y, span[0] + 1, span.at(-1) - 1];
      });
    }),
  ),
);
// Sample the painted neck through the collar so the fade meets the original
// outfit contour without introducing a corner at the end of the fit.
const neckRows = Array.from(
  { length: 10 },
  (_, index) => chinY - 4 + index * 2,
);
const necks = poses.map((_, pose) =>
  bodyTypeNames.flatMap((_, bodyType) =>
    buildNames.flatMap((_, build) =>
      outfits.map((outfit, index) => {
        const layer = sampler(kitBody(index, build, pose, bodyType));
        const skin = sampler(bodySkinSprite(0, index, build, pose, bodyType));
        return neckRows.map((y) => {
          const span = [];
          for (let x = Math.ceil(layer.bounds[0]); x <= layer.bounds[2]; x++) {
            if (opaque(layer.pixel(x, y))) span.push(x);
          }
          if (!span.length)
            throw new Error(
              `Missing painted neck: ${outfit.name} / ${bodyType} / ${build} / ${pose} at y=${y}`,
            );
          // Detect fabric on each side separately. A turned lapel often
          // reaches the chin well before the opposite side. Ignore a thin
          // fringe of antialiasing at the edge of the skin overlay.
          const fabric = (edge) =>
            edge.every((x) => (skin.pixel(x, y) & 255) < 48);
          const sides =
            (fabric(span.slice(0, 3)) ? 1 : 0) |
            (fabric(span.slice(-3)) ? 2 : 0);
          return [y, span[0] - 2, span.at(-1) + 2, sides];
        });
      }),
    ),
  ),
);
const json = JSON.stringify({ faces, necks }) + "\n";
if (process.argv.includes("--write")) {
  writeFileSync(destination, json);
} else if (
  readFileSync(destination, "utf8").replaceAll("\r\n", "\n") !== json
) {
  throw new Error(
    "Jaw fit sockets are stale. Run npm run avatar:prepare after baking.",
  );
}
console.log(
  `${faceNames.length * jawShapes.length * 2} jaw sockets and ${necks.flat().length} neckline contours verified.`,
);
