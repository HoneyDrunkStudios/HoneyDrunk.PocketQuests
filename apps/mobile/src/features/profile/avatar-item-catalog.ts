import trouserFits from "./avatar-trouser-fits.json";
import { kitBody, type KitSprite } from "./avatar-kit";
import { avatarItems } from "./avatar-item-data";
import {
  faceNames,
  frontPose,
  skinTones,
  type AvatarLook,
} from "./avatar-look";
import { headRegistration } from "./avatar-fit";
import { legacyFaceLandmarks } from "./avatar-face-landmarks";
import { noseSprites } from "./avatar-nose-data";
import { type PoseAnchor } from "./avatar-pose-slots";
import {
  posePartLayers,
  type NoseMaterial,
  type PosePart,
  type PosePoint,
  type PoseTemplate,
} from "./avatar-pose-template";

export type AvatarItem = {
  id: string;
  name: string;
  slot: PosePart["slot"];
  rewardId: string | null;
  material?: NoseMaterial;
  footwear?: 0 | 4;
  trouserDye?: "indigo" | "pine" | "wine";
  variants: readonly {
    pose?: number;
    template?: string;
    parts: readonly PosePart[];
  }[];
};

const itemsById = new Map(avatarItems.map((item) => [item.id, item]));

// Left belt anchors in the existing body art, by pose, body type and build.
// This is rig data shared by every item that clips to the left belt.
const beltX = [
  [
    [162, 155, 150, 169],
    [161, 154, 149, 164],
  ],
  [
    [159, 153, 148, 166],
    [156, 150, 153, 161],
  ],
  [
    [154, 147, 143, 156],
    [150, 145, 138, 152],
  ],
] as const;

export function avatarItemAnchors(
  look: AvatarLook,
  pose: number,
  template?: PoseTemplate,
) {
  if (template) return template.anchors;
  const { leftLobe, rightLobe } = legacyFaceLandmarks(look.face, pose);
  const head = headRegistration(look, pose);
  const lobe = ([x, y]: PosePoint): PosePoint => [
    x * head.scale + head.x,
    y * head.scale + head.y,
  ];
  const anchors: Partial<Record<PoseAnchor, PosePoint>> = {
    beltLeft: [beltX[pose][look.bodyType][look.build], 369],
    waist: [pose === frontPose ? 200 : 214, 369],
    leftLobe: lobe(leftLobe),
    rightLobe: lobe(rightLobe),
  };
  return anchors;
}

// Both starter kits share a registered ankle line. Crop in rig space so
// changes of pose, body type and build always select matching feet.
export const ankleY = 709;
export function footwearSprite(
  outfit: number,
  look: AvatarLook,
  pose: number,
): KitSprite {
  const {
    atlas,
    region: [sx, sy, sw, sh],
    placement: [x, y, w, h],
  } = kitBody(outfit, look.build, pose, look.bodyType);
  const cut = (ankleY - y) / h;
  return {
    atlas,
    region: [sx, sy + sh * cut, sw, sh * (1 - cut)],
    placement: [x, ankleY, w, y + h - ankleY],
  };
}

export function avatarItemFit(
  item: AvatarItem,
  look: AvatarLook,
  pose: number,
  anchors: Partial<Record<PoseAnchor, PosePoint>>,
  template?: PoseTemplate,
) {
  if (item.trouserDye)
    return [
      {
        slot: "pants",
        sprite: kitBody(look.outfit, look.build, pose, look.bodyType),
      },
    ] satisfies readonly PosePart[];
  if (item.footwear !== undefined)
    return [
      { slot: "shoes", sprite: footwearSprite(item.footwear, look, pose) },
    ] satisfies readonly PosePart[];
  if (item.material) {
    const style = item.material;
    const sheet = noseSprites[style][pose === frontPose ? 1 : 0];
    return [
      {
        slot: "nose",
        skinSprites:
          template?.noses[style] ??
          skinTones.map(
            (_, tone) => sheet[tone * faceNames.length + look.face],
          ),
      },
    ] satisfies readonly PosePart[];
  }
  const variants = item.variants;
  const variant =
    (template && variants.find((fit) => fit.template === template.id)) ??
    variants.find((fit) => fit.pose === pose) ??
    variants.find(
      (fit) => fit.pose === undefined && fit.template === undefined,
    );
  if (
    variant?.parts.every((part) =>
      "layers" in part
        ? Boolean(anchors[part.anchor])
        : Boolean(
            template &&
            ("skinSprites" in part ||
              template.garmentSlots.includes(part.slot)),
          ),
    )
  ) {
    return variant.parts;
  }
}

export function avatarItemLayers(
  look: AvatarLook,
  pose: number,
  template: PoseTemplate | undefined,
  itemIds: readonly string[] = [],
) {
  const anchors = avatarItemAnchors(look, pose, template);
  const slots = new Set<PosePart["slot"]>();
  const parts: PosePart[] = [];
  let footwear: KitSprite | undefined;
  let trousers:
    | {
        sprite: KitSprite;
        dye: NonNullable<AvatarItem["trouserDye"]>;
        path: string;
      }
    | undefined;
  for (const id of itemIds) {
    const item = itemsById.get(id);
    if (!item || slots.has(item.slot)) continue;
    const fit = avatarItemFit(item, look, pose, anchors, template);
    if (!fit) continue;
    slots.add(item.slot);
    // Keep the template's painted cuff above the cut. Authored garment
    // variants still replace the full slot, including their own cuff.
    if (item.footwear !== undefined && fit[0] && "sprite" in fit[0]) {
      footwear = fit[0].sprite;
    } else if (item.trouserDye && fit[0] && "sprite" in fit[0]) {
      trousers = {
        sprite: fit[0].sprite,
        dye: item.trouserDye,
        path: trouserFits[look.outfit][look.bodyType][pose][look.build],
      };
    } else parts.push(...fit);
  }
  return {
    ...posePartLayers(template, look.skin, parts, anchors),
    footwear,
    trousers,
  };
}
