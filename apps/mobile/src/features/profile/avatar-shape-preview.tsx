import { View } from "react-native";
import Svg, { Ellipse, Path } from "react-native-svg";
import data from "./avatar-outline-data.json";
import type { AvatarLook } from "./avatar-look";
import { poseTemplateFor } from "./avatar-pose-template";

export type AvatarOutlineFocus = "eyes" | "jaw" | "body";

const fill = "#ECEDEF";
const edge = "#656B78";
const eyeRadii = [
  [11, 7],
  [12, 9],
  [11, 4],
] as const;
const jawDiagrams = [
  "M19 10 Q20 23 26 29 Q36 39 46 29 Q52 23 53 10",
  "M19 10 Q21 22 27 27 L33 33 Q36 36 39 33 L45 27 Q51 22 53 10",
  "M19 10 L20 23 Q20 31 27 32 H45 Q52 31 52 23 L53 10",
];
const matched = new Map(Object.entries(data.matched));

export function AvatarShapePreview({
  look,
  focus,
}: Readonly<{ look: AvatarLook; focus: AvatarOutlineFocus }>) {
  if (focus === "eyes") {
    const [rx, ry] = eyeRadii[look.eyeShape];
    return (
      <View pointerEvents="none" aria-hidden>
        <Svg width={76} height={42} viewBox="0 0 76 42">
          <Ellipse cx={21} cy={21} rx={rx} ry={ry} fill="#A3A8B2" />
          <Ellipse cx={55} cy={21} rx={rx} ry={ry} fill="#A3A8B2" />
        </Svg>
      </View>
    );
  }
  if (focus === "jaw") {
    return (
      <View pointerEvents="none" aria-hidden>
        <Svg width={76} height={42} viewBox="0 0 72 40">
          <Path
            d={jawDiagrams[look.jaw]}
            fill="none"
            stroke={edge}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </View>
    );
  }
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
