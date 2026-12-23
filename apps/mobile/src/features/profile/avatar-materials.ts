import { bodies, faces, hair, materialFrames } from "./avatar-material-data";
import { eyeballs, eyes, featureFrames, jaws } from "./avatar-feature-data";
import {
  buildNames,
  faceNames,
  frontPose,
  hairStyles,
  outfits,
} from "./avatar-look";
import type { KitSprite } from "./avatar-kit";

export function bodySkinSprite(
  skin: number,
  outfit: number,
  build: number,
  pose: number,
  bodyType: number,
): KitSprite {
  const index =
    (bodyType * buildNames.length + build) * outfits.length + outfit;
  return { atlas: bodies[pose][skin], ...materialFrames.bodies[pose][index] };
}

export function faceSprite(
  face: number,
  pose: number,
  skin: number,
  jaw = 0,
): KitSprite {
  const sheet = pose === frontPose ? 1 : 0;
  const index = skin * faceNames.length + face;
  if (jaw) {
    return {
      atlas: jaws[sheet][jaw - 1],
      ...featureFrames.jaws[sheet][jaw - 1][index],
    };
  }
  return {
    atlas: faces[sheet],
    ...materialFrames.faces[sheet][index],
  };
}

export function faceEyeSprite(
  face: number,
  pose: number,
  skin: number,
  choice: number,
): KitSprite | null {
  if (!choice) return null;
  const sheet = pose === frontPose ? 1 : 0;
  const index = skin * faceNames.length + face;
  return {
    atlas: eyes[sheet][choice - 1],
    ...featureFrames.eyes[sheet][choice - 1][index],
  };
}

/** The sclera and iris are the same sprite on every skin palette. */
export function eyeballSprite(
  face: number,
  pose: number,
  shape: number,
  color: number,
): KitSprite {
  const sheet = pose === frontPose ? 1 : 0;
  const index = color * faceNames.length + face;
  return {
    atlas: eyeballs[sheet][shape],
    ...featureFrames.eyeballs[sheet][shape][index],
  };
}

export function hairSprite(
  style: number,
  pose: number,
  color: number,
): KitSprite | null {
  const count = hairStyles.length - 1;
  if (style === count) return null;
  const sheet = pose === frontPose ? 1 : 0;
  return {
    atlas: hair[sheet],
    ...materialFrames.hair[sheet][color * count + style],
  };
}
