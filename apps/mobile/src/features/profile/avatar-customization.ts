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
  rollableHairColors,
  rollHairColor,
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

/** Share of rolled travelers that add glasses or a scarf as a second item. */
const secondItemChance = 0.33;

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
  // A shuffle that lands on the same look reads as a dead button, so roll
  // again. Sixteen tries is far more than any section with a choice needs.
  let next = code;
  for (let attempt = 0; attempt < 16 && next === code; attempt++)
    next = rollSection(code, section, rewards, kept, random);
  return next;
}

/** A second starter item for some travelers, never the one already worn. */
function rollSecondItem(accessory: number, random: () => number) {
  const others = [1, 2].filter((value) => value + 3 !== accessory);
  const second = (random() - (1 - secondItemChance)) / secondItemChance;
  if (second < 0) return 0;
  return others[Math.min(others.length - 1, Math.floor(second * others.length))];
}

/** Whether the look's current piece in a slot is one the player may wear. */
function wearsOwned(
  slot: keyof AvatarLook,
  look: AvatarLook,
  rewards: State["entitlements"],
) {
  if (slot === "outfit")
    return availableCosmetic(outfits[look.outfit].rewardId, rewards);
  if (slot === "accessory")
    return availableCosmetic(accessories[look.accessory].rewardId, rewards);
  return true;
}

/** The same item cannot sit in both accessory slots; a kept slot wins. */
function settleAccessoryClash(
  look: AvatarLook,
  kept: Partial<Record<keyof AvatarLook, boolean>>,
) {
  if (!look.extra || look.accessory !== look.extra + 3) return;
  if (!kept.extra) look.extra = 0;
  else if (!kept.accessory) look.accessory = 0;
}

function rollSection(
  code: string,
  section: AvatarSection | "All",
  rewards: State["entitlements"],
  kept: Partial<Record<keyof AvatarLook, boolean>>,
  random: () => number,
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
  // A second starter item is the exception: with the accessory odds, about
  // one traveler in eight ends up wearing two.
  candidate.extra = rollSecondItem(candidate.accessory, random);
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
  for (const slot of slots)
    if (!kept[slot] || !wearsOwned(slot, current, rewards))
      current[slot] = candidate[slot];
  // The candidate's hair was chosen for the candidate's skin, not this one.
  if (
    (slots as readonly string[]).includes("hairColor") &&
    !kept.hairColor &&
    !rollableHairColors(current.skin).includes(current.hairColor)
  )
    current.hairColor = rollHairColor(current.skin, random());
  if (
    (section === "Face" || section === "Identity" || section === "All") &&
    !kept.face &&
    current.bodyType !== candidate.bodyType
  )
    current.face = pick(facesForBody(current.bodyType));
  if (section === "All" || section === "Accessories")
    settleAccessoryClash(current, kept);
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
