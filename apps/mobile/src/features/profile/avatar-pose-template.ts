import type { KitSprite } from "./avatar-kit";
import {
  avatarPoseSlots,
  type AttachmentSide,
  type AttachmentSlot,
  type FeatureSlot,
  type GarmentSlot,
  type PoseAnchor,
} from "./avatar-pose-slots";
import { poseTemplates } from "./avatar-matched-data";
import {
  eyeColors,
  eyeShapes,
  jawShapes,
  type AvatarLook,
} from "./avatar-look";
import { hairLayerMasks, scarfAtNeck } from "./avatar-fit";
import { hairSprite } from "./avatar-materials";

export type PosePoint = readonly [number, number];
export type NoseMaterial = "rounded" | "slim";
const selectionKeys = ["bodyType", "build", "outfit", "face", "pose"] as const;
type PoseSelection = Pick<AvatarLook, (typeof selectionKeys)[number]>;

export type PoseTemplate = {
  id: string;
  version: number;
  match: PoseSelection;
  anchors: Record<PoseAnchor, PosePoint>;
  neckWidth: number;
  hairWraps: Partial<Record<number, { rearStart: number; rearScaleY: number }>>;
  garmentSlots: readonly GarmentSlot[];
  garments: readonly KitSprite[];
  arms: readonly KitSprite[];
  heads: readonly KitSprite[];
  noses: Readonly<Record<NoseMaterial, readonly KitSprite[]>>;
  eyelids: readonly KitSprite[];
  eyes: readonly KitSprite[];
};

export function poseTemplateFor(look: AvatarLook, pose: number) {
  const selection = { ...look, pose };
  return poseTemplates.find((template) =>
    selectionKeys.every((key) => template.match[key] === selection[key]),
  );
}

type PinnedAttachment = {
  [S in AttachmentSlot]: {
    slot: S;
    anchor: (typeof avatarPoseSlots)[S]["anchors"][number];
    layers: readonly {
      side: AttachmentSide;
      sprite: KitSprite;
      // The point on this part that meets the rig anchor, in rig units
      // relative to the top left of its sprite placement.
      pin: PosePoint;
      angle?: number;
    }[];
  };
}[AttachmentSlot];

export type PosePart =
  | { slot: GarmentSlot; sprite: KitSprite }
  | { slot: FeatureSlot; skinSprites: readonly KitSprite[] }
  | PinnedAttachment;

type PlacedAttachment = KitSprite & {
  rotation?: readonly [number, number, number];
};

export function posePartLayers(
  template: PoseTemplate | undefined,
  skin: number,
  parts: readonly PosePart[] = [],
  anchors: Partial<Record<PoseAnchor, PosePoint>> = template?.anchors ?? {},
) {
  const swaps: Partial<Record<GarmentSlot, KitSprite>> = {};
  const features: Partial<Record<FeatureSlot, KitSprite>> = {};
  const attachments: Record<AttachmentSide, PlacedAttachment[]> = {
    rear: [],
    underArms: [],
    front: [],
  };
  for (const part of parts) {
    if ("layers" in part) {
      const anchor = anchors[part.anchor];
      if (!anchor) continue;
      const [x, y] = anchor;
      for (const { side, sprite, pin, angle } of part.layers) {
        const [, , width, height] = sprite.placement;
        attachments[side].push({
          ...sprite,
          placement: [x - pin[0], y - pin[1], width, height],
          rotation: angle ? [angle, x, y] : undefined,
        });
      }
    } else if ("skinSprites" in part) {
      const sprite = part.skinSprites[skin];
      if (sprite) features[part.slot] = sprite;
    } else {
      swaps[part.slot] = part.sprite;
    }
  }
  return {
    wardrobe: template ? poseWardrobe(template, swaps) : [],
    features: Object.values(features),
    ...attachments,
  };
}

function poseWardrobe(
  template: PoseTemplate,
  swaps: Partial<Record<GarmentSlot, KitSprite>>,
) {
  return template.garmentSlots.map((slot, index) => ({
    slot,
    sprite: swaps[slot] ?? template.garments[index],
  }));
}

export function poseAnatomy(template: PoseTemplate, look: AvatarLook) {
  return {
    arms: template.arms[look.skin],
    head: template.heads[look.skin * jawShapes.length + look.jaw],
    lids: look.eyeShape
      ? template.eyelids[look.skin * (eyeShapes.length - 1) + look.eyeShape - 1]
      : undefined,
    eyes: template.eyes[look.eyeShape * eyeColors.length + look.eyeColor],
  };
}

export function poseSlotAnchors<K extends keyof typeof avatarPoseSlots>(
  template: PoseTemplate,
  slot: K,
) {
  return avatarPoseSlots[slot].anchors.map((name) => template.anchors[name]);
}

export function poseGlassesFit(template: PoseTemplate) {
  const [left, right] = poseSlotAnchors(template, "glasses");
  return {
    left,
    right,
    radius: Math.hypot(right[0] - left[0], right[1] - left[1]) * 0.39,
  };
}

export function poseScarfFit(template: PoseTemplate) {
  const [[x, y]] = poseSlotAnchors(template, "scarf");
  return scarfAtNeck(x, template.neckWidth, y - 20);
}

export function poseHairFit(
  look: AvatarLook,
  pose: number,
  template?: PoseTemplate,
) {
  const sprite = hairSprite(look.hairStyle, pose, look.hairColor);
  if (!sprite) return null;
  const wrap = template?.hairWraps[look.hairStyle];
  if (!wrap) {
    const masks = hairLayerMasks(sprite, pose, look.hairStyle);
    return {
      front: { sprite, mask: masks.front },
      rear: masks.rear ? { sprite, mask: masks.rear } : undefined,
    };
  }
  // Keep the cap on the original hairline. Hang the lower lock behind
  // the collar, so the garment naturally hides the end of the rear sprite.
  const { rearStart, rearScaleY } = wrap;
  const [sx, sy, sw, sh] = sprite.region;
  const [x, y, width, height] = sprite.placement;
  const seam = sy + ((rearStart - y) * sh) / height;
  return {
    front: { sprite, mask: `M${sx} ${sy}H${sx + sw}V${seam}H${sx}Z` },
    rear: {
      sprite: {
        ...sprite,
        placement: [
          x,
          rearStart + (y - rearStart) * rearScaleY,
          width,
          height * rearScaleY,
        ] as const,
      },
      mask: `M${sx} ${seam - 1}H${sx + sw}V${sy + sh}H${sx}Z`,
    },
  };
}
