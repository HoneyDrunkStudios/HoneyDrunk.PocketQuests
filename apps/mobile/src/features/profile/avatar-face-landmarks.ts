import { kitFace } from "./avatar-kit";
import { frontPose } from "./avatar-look";
import type { PosePoint } from "./avatar-pose-template";

// Nose tips and ear lobes measured in pixels on the original face sheets.
export const faceLandmarks = [
  [
    [
      [193, 252],
      [105, 279],
      [347, 269],
    ],
    [
      [634, 251],
      [549, 283],
      [790, 269],
    ],
    [
      [1078, 252],
      [993, 281],
      [1237, 270],
    ],
    [
      [1522, 254],
      [1437, 283],
      [1678, 270],
    ],
    [
      [192, 701],
      [104, 724],
      [349, 714],
    ],
    [
      [635, 700],
      [549, 725],
      [791, 715],
    ],
    [
      [1078, 698],
      [993, 726],
      [1234, 716],
    ],
  ],
  [
    [
      [222, 265],
      [98, 284],
      [348, 283],
    ],
    [
      [666, 266],
      [541, 285],
      [791, 283],
    ],
    [
      [1109, 266],
      [986, 283],
      [1234, 282],
    ],
    [
      [1553, 268],
      [1428, 286],
      [1680, 284],
    ],
    [
      [222, 710],
      [97, 729],
      [348, 728],
    ],
    [
      [665, 710],
      [541, 730],
      [791, 727],
    ],
    [
      [1109, 709],
      [986, 730],
      [1236, 728],
    ],
  ],
] as const;

export function legacyFaceLandmarks(face: number, pose: number) {
  const {
    region: [sx, sy, sw, sh],
    placement: [x, y, w, h],
  } = kitFace(face, pose);
  const [nose, leftLobe, rightLobe] = faceLandmarks[pose === frontPose ? 1 : 0][
    face
  ].map(([px, py]): PosePoint => [
    x + ((px - sx) * w) / sw,
    y + ((py - sy) * h) / sh,
  ]);
  return { nose, leftLobe, rightLobe };
}
