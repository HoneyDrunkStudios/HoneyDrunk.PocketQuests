import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import data from "./avatar-outline-data.json";
import type { AvatarLook } from "./avatar-look";
import { poseTemplateFor } from "./avatar-pose-template";

const fill = "#ECEDEF";
const edge = "#656B78";
const matched = new Map(Object.entries(data.matched));

export function AvatarShapePreview({ look }: Readonly<{ look: AvatarLook }>) {
  const template = poseTemplateFor(look, look.pose);
  const path =
    (template && matched.get(template.id)) ??
    data.bodies[look.pose][look.bodyType][look.build];
  return (
    <View pointerEvents="none" aria-hidden>
      <Svg width={61} height={94} viewBox={data.bodyFrame.join(" ")}>
        <Path
          d={path}
          fill={fill}
          fillRule="evenodd"
          stroke={edge}
          strokeWidth={8}
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}
