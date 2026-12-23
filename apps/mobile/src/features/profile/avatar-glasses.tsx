import { Circle, G, Path } from "react-native-svg";
import { kitFace } from "./avatar-kit";
import { frontPose } from "./avatar-look";

import { angledEyes, frontEyes } from "./avatar-eye-anchors";

export function glassesFit(face: number, pose: number) {
  const sprite = kitFace(face, pose);
  const [sx, sy, sw, sh] = sprite.region;
  const [x, y, w, h] = sprite.placement;
  const [lx, ly, rx, ry] = (pose === frontPose ? frontEyes : angledEyes)[face];
  const left = [x + ((lx - sx) * w) / sw, y + ((ly - sy) * h) / sh];
  const right = [x + ((rx - sx) * w) / sw, y + ((ry - sy) * h) / sh];
  return {
    left,
    right,
    radius: Math.hypot(right[0] - left[0], right[1] - left[1]) * 0.39,
  };
}

/** Transparent lenses stay centered on each face's eyes, in either pose. */
export function AvatarGlasses({
  face,
  pose,
  alignment,
}: Readonly<{
  face: number;
  pose: number;
  alignment?: {
    left: readonly number[];
    right: readonly number[];
    radius: number;
  };
}>) {
  const {
    left: [lx, ly],
    right: [rx, ry],
    radius,
  } = alignment ?? glassesFit(face, pose);
  return (
    <G stroke="#6C4329" strokeWidth={1.4} fill="none">
      <Path
        d={`M${lx + radius} ${ly - 1} Q${(lx + rx) / 2} ${(ly + ry) / 2 - 5} ${rx - radius} ${ry - 1}`}
      />
      <Path
        d={`M${lx - radius} ${ly - 2} l-6 -3 M${rx + radius} ${ry - 2} l6 -3`}
      />
      <Circle cx={lx} cy={ly} r={radius} fill="#D8E9EF" fillOpacity={0.08} />
      <Circle cx={rx} cy={ry} r={radius} fill="#D8E9EF" fillOpacity={0.08} />
      <G stroke="#D4A567" strokeWidth={0.45}>
        <Circle cx={lx} cy={ly} r={radius - 0.6} />
        <Circle cx={rx} cy={ry} r={radius - 0.6} />
      </G>
    </G>
  );
}
