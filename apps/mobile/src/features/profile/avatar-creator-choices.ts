import { facesForBody, avatarItemsById, type AvatarLook } from "./avatar-look";

export function selectAvatarItem(
  look: AvatarLook,
  slot: string,
  itemId?: string,
) {
  if (!itemId && look.itemIds === undefined) return look;
  const itemIds = (look.itemIds ?? []).filter(
    (id) => avatarItemsById.get(id)?.slot !== slot,
  );
  if (itemId) itemIds.push(itemId);
  return { ...look, itemIds };
}

export { facesForBody } from "./avatar-look";
export function matchingFace(face: number, bodyType: number) {
  const choices = facesForBody(bodyType);
  return choices.includes(face) ? face : choices[0];
}

type FacePreset = Readonly<{
  name: string;
  faces: readonly [male: number, female: number];
  skin: number;
  eyeShape: number;
  eyeColor: number;
  jaw: number;
}>;

export const facePresets: readonly FacePreset[] = [
  {
    name: "Deep warm",
    faces: [4, 5],
    skin: 5,
    eyeShape: 0,
    eyeColor: 1,
    jaw: 0,
  },
  {
    name: "Rich brown",
    faces: [6, 2],
    skin: 4,
    eyeShape: 1,
    eyeColor: 1,
    jaw: 0,
  },
  { name: "Golden", faces: [1, 3], skin: 2, eyeShape: 2, eyeColor: 1, jaw: 1 },
  {
    name: "Fair cool",
    faces: [6, 0],
    skin: 0,
    eyeShape: 0,
    eyeColor: 5,
    jaw: 0,
  },
];

export function applyFacePreset(
  look: AvatarLook,
  preset: FacePreset,
): AvatarLook {
  return {
    ...selectAvatarItem(look, "nose"),
    skin: preset.skin,
    face: preset.faces[look.bodyType === 1 ? 1 : 0],
    eyeShape: preset.eyeShape,
    eyeColor: preset.eyeColor,
    jaw: preset.jaw,
  };
}

export function wornAccessories(look: AvatarLook): number[] {
  return [...new Set([look.accessory, look.extra ? look.extra + 3 : 0])].filter(
    Boolean,
  );
}

/** A quest item takes the primary slot. Glasses and scarf can use either slot. */
export function toggleAccessory(
  look: AvatarLook,
  item: number,
  replace?: number,
): AvatarLook | null {
  const worn = wornAccessories(look);
  let next = worn.filter((value) => value !== item);
  if (!worn.includes(item)) {
    if (item < 4) {
      next = next.filter((value) => value >= 4);
      // When both starter items are worn, neither is the obvious one to remove.
      if (next.length === 2) {
        if (replace === undefined || !next.includes(replace)) return null;
        next = next.filter((value) => value !== replace);
      }
    } else if (next.length === 2) {
      next = next.filter((value) => value < 4);
    }
    next.push(item);
  }
  next.sort((a, b) => a - b);
  return { ...look, accessory: next[0] ?? 0, extra: next[1] ? next[1] - 3 : 0 };
}

/** Shuffle only the active piece, skipping the current art even when it is inherited. */
export function shuffleClothingPiece(
  look: AvatarLook,
  detail: "Boots" | "Trousers",
  available: readonly { id: string; footwear?: number }[],
  random = Math.random,
): AvatarLook {
  const boots = detail === "Boots";
  const current = available.find((item) => look.itemIds?.includes(item.id));
  const worn = current?.footwear ?? look.outfit;
  const alternatives = available.filter((item) =>
    boots ? item.footwear !== worn : item.id !== current?.id,
  );
  const options: (string | undefined)[] = alternatives.map((item) => item.id);
  // Include reverting to the outfit when it gives a distinct appearance.
  if (
    current &&
    (!boots ||
      (worn !== look.outfit &&
        !alternatives.some((item) => item.footwear === look.outfit)))
  ) {
    options.push(undefined);
  }
  if (!options.length) return look;
  const id = options[Math.floor(random() * options.length)];
  return selectAvatarItem(look, boots ? "shoes" : "pants", id);
}
