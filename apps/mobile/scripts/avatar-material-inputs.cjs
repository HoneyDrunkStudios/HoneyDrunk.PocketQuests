const { loadAvatarModules } = require("./avatar-modules.cjs");
const app = loadAvatarModules((filename) => filename);
const { avatarRig, kitBody, kitFace } = app(
  "./src/features/profile/avatar-kit.ts",
);
const { fittedHair } = app("./src/features/profile/avatar-fit.ts");
const { faceLandmarks } = app("./src/features/profile/avatar-face-landmarks.ts");
const { angledEyes, frontEyes } = app(
  "./src/features/profile/avatar-eye-anchors.ts",
);
const {
  poses,
  bodyTypeNames,
  buildNames,
  outfits,
  faceNames,
  hairStyles,
  skinTones,
  hairColors,
  frontPose,
  eyeColors,
} = app("./src/features/profile/avatar-look.ts");

const bodies = poses.map((_, pose) =>
  bodyTypeNames.flatMap((_, body) =>
    buildNames.flatMap((_, build) =>
      outfits.map((_, outfit) => ({
        ...kitBody(outfit, build, pose, body),
        protectCowl: pose !== frontPose && outfit === 0,
      })),
    ),
  ),
);
const headPoses = [0, frontPose];
const faces = headPoses.map((pose, sheet) =>
  faceNames.map((_, face) => ({
    ...kitFace(face, pose),
    eyes: (pose === frontPose ? frontEyes : angledEyes)[face],
    nose: faceLandmarks[sheet][face][0],
  })),
);
const hair = headPoses.map((pose) =>
  hairStyles.slice(0, -1).map((_, style) => fittedHair(style, pose).sprite),
);
console.log(
  JSON.stringify({
    bodies,
    faces,
    hair,
    skinTones,
    hairColors,
    eyeColors,
    chinY: avatarRig.chinY,
    headSeat: avatarRig.headSeat,
    frontPose,
  }),
);
