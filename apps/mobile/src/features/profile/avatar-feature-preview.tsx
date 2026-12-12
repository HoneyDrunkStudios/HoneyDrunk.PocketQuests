import { View } from "react-native";
import Svg from "react-native-svg";
import { avatarItemLayers } from "./avatar-item-catalog";
import { legacyFaceLandmarks } from "./avatar-face-landmarks";
import type { AvatarLook } from "./avatar-look";
import { eyeballSprite, faceEyeSprite, faceSprite } from "./avatar-materials";
import { poseAnatomy, poseTemplateFor } from "./avatar-pose-template";
import { AvatarSprite } from "./avatar-sprite";

export function AvatarNosePreview({ look }: Readonly<{ look: AvatarLook }>) {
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
  const patches = avatarItemLayers(look, pose, template, look.itemIds).features;
  return (
    <View pointerEvents="none" accessible={false} aria-hidden>
      <Svg
        width={84}
        height={42}
        viewBox={`${nose[0] - 19} ${nose[1] - 14} 38 24`}
      >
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
