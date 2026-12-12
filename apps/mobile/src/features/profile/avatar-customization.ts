import avatarItemRules from "./avatar-item-rules.json";
import type { State } from "../../shared/contracts";
import {
  accessories,
  availableCosmetic,
  decodeAvatar,
  encodeAvatar,
  outfits,
  facesForBody,
  poses,
  backdrops,
  randomAvatar,
  type AvatarLook,
} from "./avatar-look";

export const avatarSectionSlots = {
  Identity: [
    "bodyType",
    "face",
    "eyeShape",
    "eyeColor",
    "jaw",
    "build",
    "skin",
  ],
  Body: ["bodyType", "build"],
  Face: ["skin", "face", "eyeShape", "eyeColor", "jaw"],
  Scene: ["pose", "backdrop"],
  Hair: ["hairColor", "hairStyle"],
  Clothing: ["outfit"],
  Accessories: ["accessory", "extra", "scarfColor"],
} as const satisfies Record<string, readonly (keyof AvatarLook)[]>;
export type AvatarSection = keyof typeof avatarSectionSlots;

export const rollGroups = ["Body", "Face", "Hair", "Clothing", "Accessories"] as const;
export type RollGroup = (typeof rollGroups)[number];

export function keptTraits(groups: readonly RollGroup[]) {
  const kept: Partial<Record<keyof AvatarLook, boolean>> = {};
  for (const group of groups) {
    for (const field of avatarSectionSlots[group]) kept[field] = true;
  }
  // Face art belongs to a body set. Changing the build is still safe.
  if (kept.face) kept.bodyType = true;
  return kept;
}

/** Changes only the selected group; kept traits and current reward ownership apply. */
export function randomizeAvatarSection(
  code: string,
  section: AvatarSection | "All",
  rewards: State["entitlements"],
  kept: Partial<Record<keyof AvatarLook, boolean>>,
  random: () => number = Math.random,
) {
  const current = decodeAvatar(code);
  const candidate = decodeAvatar(randomAvatar(rewards, random));
  // Both extras are starter items. Randomization never grants reward gear.
  const pick = (values: readonly number[]) =>
    values[
      Math.min(
        values.length - 1,
        Math.max(0, Math.floor(random() * values.length)),
      )
    ];
  candidate.extra = pick(
    [0, 1, 2].filter((value) => !value || value + 3 !== candidate.accessory),
  );
  candidate.scarfColor = Math.min(7, Math.max(0, Math.floor(random() * 8)));
  // Full rerolls intentionally preserve the player’s chosen scene.
  if (section === "Scene") {
    const unlocked = (items: typeof poses) =>
      items.flatMap((item, index) =>
        availableCosmetic(item.rewardId, rewards) ? [index] : [],
      );
    candidate.pose = pick(unlocked(poses));
    candidate.backdrop = pick(unlocked(backdrops));
  }
  const slots =
    section === "All"
      ? [
          ...avatarSectionSlots.Identity,
          ...avatarSectionSlots.Hair,
          ...avatarSectionSlots.Clothing,
          ...avatarSectionSlots.Accessories,
        ]
      : avatarSectionSlots[section];
  for (const slot of slots) {
    let owned = true;
    if (slot === "outfit")
      owned = availableCosmetic(outfits[current.outfit].rewardId, rewards);
    if (slot === "accessory")
      owned = availableCosmetic(
        accessories[current.accessory].rewardId,
        rewards,
      );
    if (!kept[slot] || !owned) current[slot] = candidate[slot];
  }
  if (
    (section === "Face" || section === "Identity" || section === "All") &&
    !kept.face &&
    current.bodyType !== candidate.bodyType
  )
    current.face = pick(facesForBody(current.bodyType));
  if (
    (section === "All" || section === "Accessories") &&
    current.extra &&
    current.accessory === current.extra + 3
  ) {
    if (!kept.extra) current.extra = 0;
    else if (!kept.accessory) current.accessory = 0;
  }
  return encodeAvatar(current);
}

const faceFeatureSlots = {
  Skin: ["skin"],
  Eyes: ["eyeShape", "eyeColor"],
  Nose: [],
  Jaw: ["jaw"],
  Shape: ["face"],
} as const satisfies Record<string, readonly (keyof AvatarLook)[]>;
export type FaceFeature = keyof typeof faceFeatureSlots;
const hairFeatureSlots = {
  "Hair style": ["hairStyle"],
  "Hair color": ["hairColor"],
} as const;
export type HairFeature = keyof typeof hairFeatureSlots;
type RestoreGroup = AvatarSection | FaceFeature | HairFeature | "Trousers" | "Boots";
const restoreSlots = {
  ...avatarSectionSlots,
  ...faceFeatureSlots,
  ...hairFeatureSlots,
  Trousers: [],
  Boots: [],
} as const;

const sectionForItem = new Map<string, RestoreGroup>(
  avatarItemRules.map(({ id, slot }) => [
    id,
    slot === "nose"
      ? "Nose"
      : slot === "pants"
        ? "Trousers"
        : slot === "shoes"
          ? "Boots"
          : "Accessories",
  ]),
);

/** An explicit preview reset affects one group, leaving all other draft choices alone. */
export function restoreAvatarSection(
  code: string,
  saved: string,
  section: RestoreGroup,
) {
  const current = decodeAvatar(code);
  const original = decodeAvatar(saved);
  for (const slot of restoreSlots[section]) current[slot] = original[slot];
  const includes = (id: string) => {
    const group = sectionForItem.get(id);
    return (
      group === section ||
      (group === "Nose" && (section === "Face" || section === "Identity"))
    );
  };
  const restored = (original.itemIds ?? []).filter(includes);
  // Keep the newer wire format once a catalog item has been worn.
  if (current.itemIds || restored.length)
    current.itemIds = [
      ...(current.itemIds ?? []).filter((id) => !includes(id)),
      ...restored,
    ];
  return encodeAvatar(current);
}
