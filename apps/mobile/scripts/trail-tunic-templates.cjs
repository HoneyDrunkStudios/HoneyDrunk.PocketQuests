const Module = require("node:module");
const { loadAvatarModules } = require("./avatar-modules.cjs");
const app = loadAvatarModules((filename) => filename);

// The template exporter can run before the generated tunic atlases exist.
const load = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "./trail-tunic-art") return {};
  return load.call(this, request, parent, isMain);
};
let kitBodyTemplate;
try {
  ({ kitBodyTemplate } = app("./src/features/profile/avatar-kit.ts"));
} finally {
  Module._load = load;
}
const { buildNames, bodyTypeNames, poses } = app(
  "./src/features/profile/avatar-look.ts",
);

const posesByBody = poses.map((_, pose) =>
  bodyTypeNames.map((_, bodyType) =>
    buildNames.map((_, build) => {
      const { atlas, placement, region } = kitBodyTemplate(
        0,
        build,
        pose,
        bodyType,
      );
      return { file: atlas.source.uri, placement, region };
    }),
  ),
);
console.log(JSON.stringify(posesByBody));
