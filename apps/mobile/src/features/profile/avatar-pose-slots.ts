/**
 * Stable authoring slots for pose templates. A slot owns its painted coverage;
 * attachments have named anchors and can provide separate rear/front layers.
 * Keep these names independent of picker order and of the compact save code.
 */
export const avatarPoseSlots = {
  anatomy: {
    anchors: ["crown", "chin", "neck", "leftSole", "rightSole"],
    kind: "anatomy",
  },
  eyebrow: { anchors: ["leftBrow", "rightBrow"], kind: "replacement" },
  nose: { anchors: ["nose"], kind: "replacement" },
  lips: { anchors: ["mouth"], kind: "replacement" },
  facialHair: { anchors: ["mouth", "chin"], kind: "attachment" },
  eyes: { anchors: ["leftEye", "rightEye"], kind: "material" },
  hair: { anchors: ["crown", "leftTemple", "rightTemple"], kind: "wrap" },
  glasses: { anchors: ["leftEye", "rightEye"], kind: "attachment" },
  earrings: {
    anchors: ["leftEar", "rightEar", "leftLobe", "rightLobe"],
    kind: "attachment",
  },
  charm: { anchors: ["beltLeft"], kind: "attachment" },
  scarf: { anchors: ["neck", "collar"], kind: "wrap" },
  shirt: { anchors: ["collar", "waist"], kind: "garment" },
  pants: {
    anchors: ["waist", "hip", "leftAnkle", "rightAnkle"],
    kind: "garment",
  },
  belt: { anchors: ["waist", "hip"], kind: "garment" },
  shoes: {
    anchors: ["leftAnkle", "rightAnkle", "leftSole", "rightSole"],
    kind: "garment",
  },
  backpack: { anchors: ["back"], kind: "wrap" },
  purse: { anchors: ["leftHand", "rightHand", "hip"], kind: "attachment" },
  staff: { anchors: ["leftHand", "rightHand"], kind: "attachment" },
  sword: {
    anchors: ["beltLeft", "leftHand", "rightHand", "hip", "back"],
    kind: "attachment",
  },
} as const;

export type PoseAnchor =
  (typeof avatarPoseSlots)[keyof typeof avatarPoseSlots]["anchors"][number];
type SlotOfKind<K> = {
  [
    S in keyof typeof avatarPoseSlots
  ]: (typeof avatarPoseSlots)[S]["kind"] extends K ? S : never;
}[keyof typeof avatarPoseSlots];
export type GarmentSlot = SlotOfKind<"garment">;
export type FeatureSlot = SlotOfKind<"replacement">;
export type AttachmentSlot = SlotOfKind<"attachment" | "wrap">;
export const avatarAttachmentSides = ["rear", "underArms", "front"] as const;
export type AttachmentSide = (typeof avatarAttachmentSides)[number];
