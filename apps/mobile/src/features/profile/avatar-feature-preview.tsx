import { View } from "react-native";
import Svg from "react-native-svg";
import { avatarItemLayers } from "./avatar-item-catalog";
import { legacyFaceLandmarks } from "./avatar-face-landmarks";
import type { AvatarLook } from "./avatar-look";
import { eyeballSprite, faceEyeSprite, faceSprite } from "./avatar-materials";
import { glassesFit } from "./avatar-glasses";
import {
  poseAnatomy,
  poseGlassesFit,
  poseTemplateFor,
} from "./avatar-pose-template";
import { AvatarSprite } from "./avatar-sprite";

export function AvatarFeaturePreview({
  look,
  focus,
}: Readonly<{ look: AvatarLook; focus: "eyes" | "nose" }>) {
  const pose = look.pose;
  const template = poseTemplateFor(look, pose);
  const anatomy = template && poseAnatomy(template, look);
  const head =
    anatomy?.head ?? faceSprite(look.face, pose, look.skin, look.jaw);
  const lids = anatomy
    ? anatomy.lids
    : faceEyeSprite(look.face, pose, look.skin, look.eyeShape);
  const eyes =
    anatomy?.eyes ??
    eyeballSprite(look.face, pose, look.eyeShape, look.eyeColor);
  const nose =
    template?.anchors.nose ?? legacyFaceLandmarks(look.face, pose).nose;
  const { left, right } = template
    ? poseGlassesFit(template)
    : glassesFit(look.face, pose);
  const frame =
    focus === "eyes"
      ? [(left[0] + right[0]) / 2 - 29, (left[1] + right[1]) / 2 - 14, 58, 28]
      : [nose[0] - 19, nose[1] - 14, 38, 24];
  const patches = avatarItemLayers(look, pose, template, look.itemIds).features;
  return (
    <View pointerEvents="none" accessible={false} aria-hidden>
      <Svg width={84} height={42} viewBox={frame.join(" ")}>
        <AvatarSprite sprite={head} />
        {patches.map((sprite, index) => (
          <AvatarSprite key={index} sprite={sprite} />
        ))}
        {lids && <AvatarSprite sprite={lids} />}
        <AvatarSprite sprite={eyes} />
      </Svg>
    </View>
  );
}
