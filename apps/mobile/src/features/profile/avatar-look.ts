import type { State } from "../../shared/contracts";
import avatarItemRules from "./avatar-item-rules.json";

export const starterAvatar = "v1:2:0:0:0:0";
export type AvatarLook = {
  skin: number;
  hairColor: number;
  hairStyle: number;
  outfit: number;
  accessory: number;
  face: number;
  eyeShape: number;
  eyeColor: number;
  jaw: number;
  build: number;
  bodyType: number;
  extra: number;
  scarfColor: number;
  pose: number;
  backdrop: number;
  room: number;
  upperLeft: number;
  upperRight: number;
  lowerLeft: number;
  lowerRight: number;
  itemIds?: readonly string[];
};
export type AvatarOrdinal = Exclude<keyof AvatarLook, "itemIds">;
export const avatarItemsById = new Map(
  avatarItemRules.map((item) => [item.id, item]),
);
const itemIdPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const irisAvatarPattern =
  /^v8:[0-5][0-7][0-7][0-5][0-5][0-6][0-3][0-2][0-7][0-2][0-2][0-1][0-2][0-2][0-6]:[0-2][0-6][0-6][0-6][0-6]$/;
export const skinTones = [
  "#D9AE93",
  "#CEA17E",
  "#C3855C",
  "#A56945",
  "#7F4E35",
  "#5E3B2C",
];
export const hairColors = [
  "#30282D",
  "#79513A",
  "#C59B63",
  "#9EA5AD",
  "#995039",
  "#242124",
  "#6B5265",
  "#476966",
];
export const hairNames = [
  "Midnight",
  "Chestnut",
  "Honey blonde",
  "Silver",
  "Copper",
  "Raven",
  "Plum",
  "Teal",
];
export const hairStyles = [
  "Swept",
  "Curls",
  "Long",
  "Cropped",
  "Tied back",
  "Braided",
  "Coils",
  "Shaved",
];
export const faceNames = [
  "Soft",
  "Angular",
  "Round",
  "Gentle",
  "Defined",
  "Heart",
  "Oval",
];
export const eyeShapes = ["Original", "More open", "Narrower"];
export const eyeColorNames = [
  "Natural",
  "Brown",
  "Amber",
  "Hazel",
  "Green",
  "Blue",
  "Gray",
];
export const eyeColors = [
  "#795139",
  "#754936",
  "#B77F38",
  "#88754A",
  "#63835A",
  "#567DA4",
  "#777F8C",
];
export const jawShapes = ["Original", "Tapered", "Square"];
export const buildNames = ["Balanced", "Broad", "Full", "Petite"];
export const bodyTypeNames = ["Male", "Female"];
export const petiteBuild = 3;
export const extraAccessories = [
  "No extra accessory",
  "Add round glasses",
  "Add linen scarf",
];
export const scarfNames = [
  "Original linen",
  "Moss",
  "Ocean",
  "Plum",
  "Rust",
  "Midnight",
  "Cream",
  "Gold",
];
export const scarfColors = [
  "#B8A98C",
  "#5C8057",
  "#397D99",
  "#86568E",
  "#B86342",
  "#33455F",
  "#E4D7BB",
  "#C59B48",
];
export const outfits = [
  { name: "Trail tunic", rewardId: null },
  { name: "Maker’s vest", rewardId: "PQ-RANK-E" },
  { name: "Cozy knit", rewardId: "PQ-RANK-D" },
  { name: "Scholar’s coat", rewardId: "PQ-RANK-C" },
  { name: "Field shirt", rewardId: null },
  { name: "City jacket", rewardId: null },
];
export const accessories = [
  { name: "No accessory", rewardId: null },
  { name: "Explorer’s satchel", rewardId: "PQ-CAT-B01" },
  { name: "Everyday toolkit", rewardId: "PQ-CAT-B02" },
  { name: "Horizon cape", rewardId: "PQ-CAT-F02" },
  { name: "Round glasses", rewardId: null },
  { name: "Linen scarf", rewardId: null },
];

export const relaxedPose = 1;
export const frontPose = 2;
export const poses = [
  { name: "At ease", rewardId: null },
  { name: "Relaxed stance", rewardId: "PQ-CAT-B01" },
  { name: "Front-facing", rewardId: null },
];
export const backdrops = [
  { name: "Floating islands", rewardId: null },
  { name: "Golden horizon", rewardId: "PQ-CAT-A01" },
  { name: "Moonlit sky", rewardId: "PQ-CAT-F02" },
];

export function decodeAvatar(code: unknown): AvatarLook {
  if (
    typeof code === "string" &&
    code.startsWith("v9:") &&
    code.length <= 512
  ) {
    const base = "v8" + code.slice(2, 24);
    const itemIds = code.length === 25 ? [] : code.slice(25).split(",");
    if (
      irisAvatarPattern.test(base) &&
      code[24] === ":" &&
      itemIds.length <= 16 &&
      itemIds.every(
        (id, index) =>
          id.length <= 31 &&
          itemIdPattern.test(id) &&
          (index === 0 || itemIds[index - 1] < id),
      )
    )
      return { ...decodeAvatar(base), itemIds };
  }
  const compact =
    typeof code === "string" &&
    ((code.length === 20 &&
      /^v5:[0-5][0-7][0-7][0-5][0-5][0-6][0-2][0-2][0-7][0-1][0-2]:[0-2][0-6][0-6][0-6][0-6]$/.test(
        code,
      )) ||
      (code.length === 21 &&
        /^v6:[0-5][0-7][0-7][0-5][0-5][0-6][0-3][0-2][0-7][0-2][0-2][0-1]:[0-2][0-6][0-6][0-6][0-6]$/.test(
          code,
        )) ||
      (code.length === 23 &&
        /^v7:[0-5][0-7][0-7][0-5][0-5][0-6][0-3][0-2][0-7][0-2][0-2][0-1][0-2][0-2]:[0-2][0-6][0-6][0-6][0-6]$/.test(
          code,
        )) ||
      (code.length === 24 && irisAvatarPattern.test(code)))
      ? code.split(":")
      : null;
  const layout = compact ? compact[2].split("").map(Number) : [0, 0, 0, 0, 0];
  const value =
    typeof code === "string" &&
    ((code.length === 12 && /^v1:[0-5]:[0-3]:[0-3]:[0-3]:[0-3]$/.test(code)) ||
      (code.length === 16 &&
        /^v2:[0-5]:[0-7]:[0-7]:[0-5]:[0-5]:[0-6]:[0-2]$/.test(code)) ||
      (code.length === 24 &&
        /^v4:[0-5]:[0-7]:[0-7]:[0-5]:[0-5]:[0-6]:[0-2]:[0-2]:[0-7]:[0-1]:[0-2]$/.test(
          code,
        )) ||
      (code.length === 20 &&
        /^v3:[0-5]:[0-7]:[0-7]:[0-5]:[0-5]:[0-6]:[0-2]:[0-2]:[0-7]$/.test(
          code,
        )))
      ? code
      : starterAvatar;
  const [
    skin,
    hairColor,
    hairStyle,
    outfit,
    accessory,
    face = 0,
    build = 0,
    extra = 0,
    scarfColor = 0,
    pose = 0,
    backdrop = 0,
    bodyType = 0,
    eyeShape = 0,
    jaw = 0,
    eyeColor = 0,
  ] = (compact ? compact[1].split("") : value.split(":").slice(1)).map(Number);
  return {
    skin,
    hairColor,
    hairStyle,
    outfit,
    accessory,
    face,
    eyeShape,
    eyeColor,
    jaw,
    build,
    bodyType,
    extra,
    scarfColor,
    pose,
    backdrop,
    room: layout[0],
    upperLeft: layout[1],
    upperRight: layout[2],
    lowerLeft: layout[3],
    lowerRight: layout[4],
  };
}
export function encodeAvatar(look: AvatarLook) {
  const hasFeatureChoices = !!(look.eyeShape || look.jaw || look.eyeColor);
  const needsExpandedCode =
    look.bodyType === 1 ||
    look.build === petiteBuild ||
    look.pose === frontPose;
  if (
    hasFeatureChoices ||
    needsExpandedCode ||
    look.itemIds !== undefined ||
    look.room ||
    look.upperLeft ||
    look.upperRight ||
    look.lowerLeft ||
    look.lowerRight
  ) {
    const core = [
      look.skin,
      look.hairColor,
      look.hairStyle,
      look.outfit,
      look.accessory,
      look.face,
      look.build,
      look.extra,
      look.scarfColor,
      look.pose,
      look.backdrop,
    ].join("");
    const layout = [
      look.room,
      look.upperLeft,
      look.upperRight,
      look.lowerLeft,
      look.lowerRight,
    ].join("");
    if (look.itemIds !== undefined) {
      const ids = [...new Set(look.itemIds)].sort().join(",");
      return `v9:${core}${look.bodyType}${look.eyeShape}${look.jaw}${look.eyeColor}:${layout}:${ids}`;
    }
    if (look.eyeColor)
      return `v8:${core}${look.bodyType}${look.eyeShape}${look.jaw}${look.eyeColor}:${layout}`;
    if (hasFeatureChoices)
      return `v7:${core}${look.bodyType}${look.eyeShape}${look.jaw}:${layout}`;
    return needsExpandedCode
      ? `v6:${core}${look.bodyType}:${layout}`
      : `v5:${core}:${layout}`;
  }
  const choices = `${look.skin}:${look.hairColor}:${look.hairStyle}:${look.outfit}:${look.accessory}`;
  if (look.pose || look.backdrop)
    return `v4:${choices}:${look.face}:${look.build}:${look.extra}:${look.scarfColor}:${look.pose}:${look.backdrop}`;
  if (look.extra || look.scarfColor)
    return `v3:${choices}:${look.face}:${look.build}:${look.extra}:${look.scarfColor}`;
  return look.face === 0 &&
    look.build === 0 &&
    look.hairColor < 4 &&
    look.hairStyle < 4 &&
    look.outfit < 4 &&
    look.accessory < 4
    ? `v1:${choices}`
    : `v2:${choices}:${look.face}:${look.build}`;
}

export const starterLooks = [
  { name: "Trail tunic", code: "v1:2:0:0:0:0" },
  { name: "Field shirt", code: "v2:2:0:0:4:0:0:0" },
  { name: "City jacket", code: "v2:2:0:0:5:0:0:0" },
];

/** Clothing previews preserve the identity the player just chose. */
export function outfitPreview(current: string, preset: string) {
  return encodeAvatar({
    ...decodeAvatar(current),
    outfit: decodeAvatar(preset).outfit,
  });
}

const bodyFaces = [
  [1, 4, 6],
  [0, 2, 3, 5],
] as const;
export function facesForBody(bodyType: number): readonly number[] {
  return bodyFaces[bodyType === 1 ? 1 : 0];
}

/** Repeatable rolls for tests and shareable looks (mulberry32). */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

// Everyday colours come up three times as often as Silver, Plum and Teal.
const hairRollWeights = [3, 3, 3, 1, 3, 3, 1, 1];
const channels = (hex: string) =>
  [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
const colourDistance = (a: string, b: string) => {
  const other = channels(b);
  return Math.hypot(...channels(a).map((value, i) => value - other[i]));
};
/** Hair colours that stay readable against a skin tone when rolled. */
export function rollableHairColors(skin: number): number[] {
  return hairColors.flatMap((colour, index) =>
    colourDistance(colour, skinTones[skin]) >= 32 ? [index] : [],
  );
}
/** One weighted hair colour for a skin tone; `roll` is a value from 0 to 1. */
export function rollHairColor(skin: number, roll: number): number {
  const options = rollableHairColors(skin);
  const total = options.reduce((sum, index) => sum + hairRollWeights[index], 0);
  let remaining = Math.min(Math.max(roll, 0), 0.999999) * total;
  for (const index of options) {
    remaining -= hairRollWeights[index];
    if (remaining < 0) return index;
  }
  return options[options.length - 1];
}
/** Share of rolled travelers that wear something in the accessory slot. */
const accessoryChance = 0.4;

/** A local preview only; randomness never grants or saves an entitlement. */
export function randomAvatar(
  rewards: State["entitlements"],
  random: () => number = Math.random,
): string {
  const pick = (count: number) =>
    Math.min(count - 1, Math.max(0, Math.floor(random() * count)));
  const owned = (items: typeof outfits) =>
    items
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => availableCosmetic(item.rewardId, rewards))
      .map(({ index }) => index);
  const clothing = owned(outfits);
  const extras = owned(accessories).filter((index) => index !== 0);
  const bodyType = pick(bodyTypeNames.length);
  const faces = facesForBody(bodyType);
  const skin = pick(skinTones.length);
  const hairColor = rollHairColor(skin, random());
  const hairStyle = pick(hairStyles.length);
  const outfit = clothing[pick(clothing.length)];
  // Most travelers go without; an accessory should feel like a choice.
  const worn = (random() - (1 - accessoryChance)) / accessoryChance;
  const accessory =
    worn < 0 || !extras.length
      ? 0
      : extras[Math.min(extras.length - 1, Math.floor(worn * extras.length))];
  return encodeAvatar({
    skin,
    hairColor,
    hairStyle,
    outfit,
    accessory,
    face: faces[pick(faces.length)],
    eyeShape: pick(eyeShapes.length),
    jaw: pick(jawShapes.length),
    build: pick(buildNames.length),
    bodyType,
    eyeColor: pick(eyeColorNames.length),
    extra: 0,
    scarfColor: 0,
    pose: 0,
    backdrop: 0,
    room: 0,
    upperLeft: 0,
    upperRight: 0,
    lowerLeft: 0,
    lowerRight: 0,
  });
}
export function availableCosmetic(
  rewardId: string | null,
  rewards: State["entitlements"],
) {
  return (
    rewardId === null ||
    rewards.some((reward) => reward.id === rewardId && reward.earned)
  );
}
export const roomStyles = [
  { name: "Traveler's Loft", rewardId: null },
  {
    name: "Sunlit Workshop",
    rewardId: "PQ-RANK-E",
  },
  {
    name: "Moonlit Study",
    rewardId: "PQ-RANK-D",
  },
];
export const roomDecorations = [
  { name: "Empty display", rewardId: null },
  { name: "Maker's Crest", rewardId: "PQ-LEVEL-02" },
  { name: "Restful Keepsake", rewardId: "PQ-LEVEL-03" },
  { name: "Scholar's Books", rewardId: "PQ-LEVEL-04" },
  { name: "Explorer's Compass", rewardId: "PQ-LEVEL-05" },
  { name: "Everyday Toolkit", rewardId: "PQ-LEVEL-06" },
  { name: "Horizon Lantern", rewardId: "PQ-LEVEL-07" },
];
export const roomSlots = [
  "upperLeft",
  "upperRight",
  "lowerLeft",
  "lowerRight",
] as const;
export type RoomSlot = (typeof roomSlots)[number];
export function canWear(look: AvatarLook, rewards: State["entitlements"]) {
  const slots = new Set<string>();
  const itemsEligible = (look.itemIds ?? []).every((id) => {
    const item = avatarItemsById.get(id);
    if (
      !item ||
      slots.has(item.slot) ||
      !availableCosmetic(item.rewardId, rewards)
    )
      return false;
    slots.add(item.slot);
    return true;
  });
  return (
    itemsEligible &&
    availableCosmetic(outfits[look.outfit].rewardId, rewards) &&
    availableCosmetic(accessories[look.accessory].rewardId, rewards) &&
    availableCosmetic(poses[look.pose].rewardId, rewards) &&
    availableCosmetic(backdrops[look.backdrop].rewardId, rewards) &&
    availableCosmetic(roomStyles[look.room].rewardId, rewards) &&
    roomSlots.every((slot) =>
      availableCosmetic(roomDecorations[look[slot]].rewardId, rewards),
    )
  );
}

/** Names of cosmetics linked to a server-confirmed reward milestone. */
export function rewardCosmetics(rewardId: string) {
  return [
    ...outfits,
    ...accessories,
    ...poses,
    ...backdrops,
    ...roomStyles,
    ...roomDecorations.slice(1),
    ...avatarItemRules,
  ]
    .filter((item) => item.rewardId === rewardId)
    .map((item) => item.name);
}
