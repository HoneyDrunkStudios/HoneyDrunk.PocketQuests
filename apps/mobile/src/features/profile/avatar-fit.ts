import type { ArtRect } from "./avatar-art";
import { avatarRig, kitHair, type KitSprite } from "./avatar-kit";
import {
  buildNames,
  frontPose,
  outfits,
  petiteBuild,
  relaxedPose,
  type AvatarLook,
} from "./avatar-look";
import sockets from "./avatar-sockets.json";
import jawSockets from "./avatar-jaw-sockets.json";

/** Change the visible crop without moving its painted pixels on the template. */
function expandCrop(sprite: KitSprite, region: ArtRect): KitSprite {
  const [sx, sy, sw, sh] = sprite.region;
  const [x, y, width, height] = sprite.placement;
  const [left, top, w, h] = region;
  return {
    ...sprite,
    region,
    placement: [
      x + ((left - sx) * width) / sw,
      y + ((top - sy) * height) / sh,
      (w * width) / sw,
      (h * height) / sh,
    ],
  };
}

export function hairLayerMasks(sprite: KitSprite, pose: number, style: number) {
  // Long hair and braids can hang in front of the ears. Shorter cuts and
  // tied-back hair tuck behind them, while keeping the fringe over the brow.
  if (style === 2 || style === 5) return {};
  const [sx, sy, sw, sh] = sprite.region;
  const [x, y, width, height] = sprite.placement;
  const earTop = (pose === frontPose ? 130 : 134) + avatarRig.headSeat;
  const seamPoints = [
    [x, earTop],
    [173, earTop],
    [180, earTop + 10],
    [220, earTop + 10],
    [228, earTop],
    [x + width, earTop],
  ];
  const seam = (overlap: number) =>
    seamPoints.map(([px, py]) => {
      const atlasX = sx + ((px - x) * sw) / width;
      const atlasY = sy + ((py - overlap - y) * sh) / height;
      return `${Math.min(sx + sw, Math.max(sx, atlasX))} ${atlasY}`;
    });
  return {
    front: `M${sx} ${sy}H${sx + sw}L${seam(0).reverse().join("L")}Z`,
    // Only the rear piece overlaps. The head still occludes the ear area;
    // one rig unit of the same paint prevents an antialias seam at the join.
    rear: `M${seam(1).join("L")}V${sy + sh}H${sx}Z`,
  };
}

/** Tuck a second row of curls behind the neck. It stays behind skin and
 * clothing and uses the same ear seam, pigment and center as the outer lock. */
export function innerCurls(sprite: KitSprite): KitSprite {
  const [x, y, width, height] = sprite.placement;
  const scale = 0.73;
  return {
    ...sprite,
    placement: [
      avatarRig.cranialCenterX + (x - avatarRig.cranialCenterX) * scale,
      y,
      width * scale,
      height,
    ],
  };
}

export function fittedHair(style: number, pose: number) {
  const source = kitHair(style, pose);
  if (!source) return null;
  const crop = sockets.frontCrops[style];
  const sprite =
    pose === frontPose
      ? expandCrop(source, [crop[0], crop[1], crop[2], crop[3]])
      : source;
  return { sprite };
}

const scarfAtlas = {
  source: require("../../../assets/avatar/accessories-starters.png"),
  width: 1774,
  height: 887,
};

const gearAtlas = {
  source: require("../../../assets/avatar/accessories.png"),
  width: 1774,
  height: 887,
};

export function fittedGear(
  look: AvatarLook,
): { sprite: KitSprite; mask?: string } | null {
  const widths =
    look.bodyType === 1 ? [1, 1.08, 1.19, 0.96] : [1, 1.15, 1.22, 0.94];
  const broad = widths[look.build];
  if (look.accessory === 1)
    return {
      sprite: {
        atlas: gearAtlas,
        region: [45, 65, 490, 720],
        placement: [146 - (broad - 1) * 50, 190, 130 * broad, 191],
      },
    };
  if (look.accessory === 2)
    return {
      sprite: {
        atlas: gearAtlas,
        region: [580, 340, 530, 230],
        placement: [145 - (broad - 1) * 50, 368, 115 * broad, 50],
      },
    };
  if (look.accessory === 3)
    return {
      sprite: {
        atlas: gearAtlas,
        region: [1070, 30, 704, 825],
        placement: [75 - (broad - 1) * 100, 173, 250 * broad, 570],
      },
      mask: "M1110 30H1774V855H1070V590H1110Z",
    };
  return null;
}

export const fullAvatarFrame = [0, -20, 400, 840] as const;
// The creator includes the collar and scarf; profile badges stay round.
export const creatorAvatarFrame = [102, 74, 196, 176] as const;
export const avatarBadgeFrame = [128, 64, 144, 164] as const;
export function fullAvatarScale(build: number) {
  return build === petiteBuild ? 0.94 : 1;
}
const scarfRegion = [1025, 105, 725, 695] as const;
// Cut along the fold at the bottom of the opening. The rear cloth is drawn
// before the body, the knot and front fold after it.
export const scarfMasks = {
  rear: "M1025 105H1750V286H1607Q1510 288 1438 342Q1356 382 1240 328L1101 262H1025Z",
  front:
    "M1025 262H1101L1240 328Q1356 382 1438 342Q1510 288 1607 286H1750V800H1025Z",
} as const;

export function fittedNeck(look: AvatarLook, pose: number) {
  const [center, width] =
    sockets.necks[pose][look.bodyType * buildNames.length + look.build][
      look.outfit
    ];
  return { center, width, y: avatarRig.chinY + 2.5 };
}

function hasRelaxedTunicCollar(look: AvatarLook, pose: number) {
  return pose === relaxedPose && look.outfit === 0 && look.bodyType === 0;
}

/** Seat the entire head assembly on the painted collar for this pose. */
export function fittedHeadX(look: AvatarLook, pose: number) {
  const delta = fittedNeck(look, pose).center - avatarRig.cranialCenterX;
  // A turned face leads the throat slightly. Preserve that asymmetry.
  const lead = pose === frontPose || hasRelaxedTunicCollar(look, pose) ? 0 : 2;
  return Math.max(-7, Math.min(7, Math.round(delta - lead)));
}

/** The older body sheets include the bottom edge of a painted chin. Seat
 * the interchangeable jaw over it. High collars need a little more clearance. */
export function fittedHeadY(look: AvatarLook, pose: number) {
  if (look.outfit === 3) return 2;
  return pose === frontPose ? 3 : 2;
}

// Scale about the jaw, not the canvas origin. Hair, glasses, features
// and the lobe anchors must all follow exactly the same transform.
export function fittedHeadScale(look: AvatarLook) {
  return [0.93, 0.955, 0.975, 0.93][look.build] ?? 1;
}

export function headRegistration(look: AvatarLook, pose: number) {
  const scale = fittedHeadScale(look);
  return {
    scale,
    x: fittedHeadX(look, pose) + avatarRig.cranialCenterX * (1 - scale),
    y:
      fittedHeadY(look, pose) +
      (avatarRig.chinY + avatarRig.headSeat) * (1 - scale),
  };
}

export function throatShadow(look: AvatarLook, pose: number) {
  const { center, width } = fittedNeck(look, pose);
  const turned = pose !== frontPose;
  const cx = center - (turned ? 4 : 0);
  const cy = avatarRig.chinY + avatarRig.headSeat + fittedHeadY(look, pose) - 5;
  // The frontal painting already carries a long shadow. Keep the extra
  // contact shadow close to the jaw instead of darkening the whole throat.
  return { cx, cy, rx: Math.min(25, width * 0.52), ry: turned ? 16 : 13 };
}

/** Keep the throat behind the jaw, then open it into the painted collar. */
export function jawBodyMask(look: AvatarLook, pose: number) {
  const head = headRegistration(look, pose);
  const jaw = jawSockets.faces[pose === frontPose ? 1 : 0][look.face][
    look.jaw
  ].map(([y, left, right]) => [
    y * head.scale + head.y,
    left * head.scale + head.x,
    right * head.scale + head.x,
  ]);
  const bodyIndex =
    (look.bodyType * buildNames.length + look.build) * outfits.length +
    look.outfit;
  const { center, width } = fittedNeck(look, pose);
  const [joinY] = jaw[jaw.length - 1];
  const neck = jawSockets.necks[pose][bodyIndex].filter(([y]) => y > joinY);
  const [endY] = neck[neck.length - 1];
  // The neck attaches behind the ears. Following the point of the chin
  // all the way down creates an hourglass notch on both sides.
  // Keep the throat narrower than the jaw even on wide collars. The
  // outline starts to flare as it approaches the shoulder line.
  const radius =
    look.bodyType === 1
      ? Math.min(18, width * 0.38)
      : Math.min(21, width * 0.425);
  // In three-quarter view the front of the throat recedes under the
  // mandible while the back rises behind the ear. Leave the painted
  // center at the collar intact so the scarf and neckline still agree.
  const turned = pose !== frontPose;
  // Register the top of the neck to the painted jaw above its tip.
  // A narrow collar alone can pull both sides in under a broad jaw.
  // On a turn, keep the nape under the rear ear as the chin leads.
  const [, jawLeft, jawRight] = jaw[2];
  // A straight-on tapered jaw needs the clearance of its own collar,
  // especially above a high lapel. Keep its original shorter blend.
  const followJaw = turned || look.jaw === 2;
  const left = followJaw
    ? Math.min(center - radius + (turned ? 3 : 0), jawLeft + 3)
    : center - radius;
  const right = followJaw
    ? Math.max(center + radius, jawRight - (turned ? 1 : 3))
    : center + radius;
  const blendHeight = followJaw ? 14 : 11;
  const fittedJaw = jaw.map(([y, l, r]) => {
    const depth = Math.max(0, 1 - (joinY - y) / blendHeight);
    const t = depth * depth * (3 - 2 * depth);
    return [y, l + (left - l) * t, r + (right - r) * t];
  });
  // Stop narrowing once the source edge belongs to the garment. Require
  // consecutive samples so one stray pixel cannot open a side of the mask.
  const collar = (side: number) =>
    neck.find(
      (row, i) => (row[3] & side) && ((neck[i + 1]?.[3] ?? 0) & side),
    )?.[0] ?? endY;
  const leftCollar = collar(1);
  const rightCollar = collar(2);
  const flare = (y: number, seam: number) => {
    const run = Math.min(endY - joinY, Math.max(11, seam + 4 - joinY));
    const t = Math.min(1, (y - joinY) / run);
    return t * t * (2.5 - 1.5 * t);
  };
  let previous = [joinY, left, right];
  const rows = [
    ...fittedJaw,
    ...neck.map(([y, l, r]) => {
      // Limit the slope through the exposed throat. Let the last two samples
      // meet the untouched painted collar where the shoulders start.
      const limit = y < endY - 3 ? (y - previous[0]) * 4.5 : Infinity;
      const fit = (next: number, old: number) =>
        Math.min(old + limit, Math.max(old - limit, next));
      const leftEdge = fit(left + (l - left) * flare(y, leftCollar), previous[1]);
      const rightEdge = fit(right + (r - right) * flare(y, rightCollar), previous[2]);
      previous = [y, leftEdge, rightEdge];
      return [y, leftEdge.toFixed(2), rightEdge.toFixed(2)];
    }),
  ];
  return [
    `M${rows[0][1]} -20`,
    ...rows.map(([y, x]) => `L${x} ${y}`),
    `L-20 ${endY + 2}V840H420V${endY + 2}`,
    ...[...rows].reverse().map(([y, , x]) => `L${x} ${y}`),
    `V-20Z`,
  ].join("");
}

export function fittedScarf(look: AvatarLook, pose: number): KitSprite {
  const { center, width: neckWidth } = fittedNeck(look, pose);
  const petiteCollar =
    hasRelaxedTunicCollar(look, pose) && look.build === petiteBuild;
  return scarfAtNeck(
    center + (petiteCollar ? 2 : 0),
    neckWidth,
    avatarRig.chinY - 22,
  );
}

export function scarfAtNeck(
  center: number,
  neckWidth: number,
  top: number,
): KitSprite {
  const width = neckWidth * 1.62;
  // The opening is slightly left of the rectangle's center because of the knot.
  // Seat the right fold on the narrower Relaxed collar.
  const x = center - width * 0.46;
  return {
    atlas: scarfAtlas,
    region: scarfRegion,
    placement: [x, top, width, 75],
  };
}

/** Extend the painted inside fold behind the wearer, using the same weave. */
export function fittedScarfLining(scarf: KitSprite): KitSprite {
  const [sx, sy, sw, sh] = scarf.region;
  const [x, y, w, h] = scarf.placement;
  // The fill stays inside the scarf's painted outer silhouette and
  // extends under both rims. Skin and the front knot still occlude it.
  const [left, top, width, height] = [1147, 213, 401, 145];
  return {
    atlas: scarf.atlas,
    region: [1210, 157, 290, 50],
    placement: [
      x + ((left - sx) * w) / sw,
      y + ((top - sy) * h) / sh,
      (width * w) / sw,
      (height * h) / sh,
    ],
  };
}
