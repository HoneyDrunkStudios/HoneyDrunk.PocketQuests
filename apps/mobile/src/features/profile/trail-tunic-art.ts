import type { KitSprite } from "./avatar-kit";
import fits from "./trail-tunic-fits.json";

const scale = 615 / 1053;
const cropTop = 298;
const cropHeight = 1351 - cropTop;
const height = cropHeight * scale;

/** The concept repaint registered to the original neck and sole coordinates. */
export const trailTunicAtEase: KitSprite = {
  atlas: {
    source: require("../../../assets/avatar/trail-tunic/at-ease-female-balanced.png"),
    width: 1024,
    height: 1536,
  },
  region: [326, cropTop, 384, cropHeight],
  placement: [100, 779 - height, 384 * scale, height],
  skinReference: [193, 130, 94],
  // Preserve the indigo cowl, cuffs and belt while recoloring exposed anatomy.
  skinMask: [
    "M440 297L550 297L545 339L542 349L545 361L553 373L562 384L561 392L551 403L538 407L523 398L511 389L503 379L490 373L482 367L475 361L468 350L468 333Z",
    "M342 614L352 608L367 606L382 608L390 613L396 622L399 632L396 645L391 661L388 675L386 686L384 704L383 723L388 734L394 743L401 755L405 768L408 785L409 804L403 810L398 807L397 812L401 821L397 829L373 829L350 815L336 789L337 755L342 726L342 711L337 670L336 632Z",
    "M626 619L639 612L651 608L661 608L668 613L673 625L676 646L679 672L685 702L690 729L696 753L703 773L706 793L699 808L680 825L649 832L645 821L655 812L660 803L653 798L655 782L654 770L653 754L657 738L655 724L648 704L642 685L635 665L629 649L624 636L621 628Z",
  ].join(""),
};

const atlases = [
  [
    require("../../../assets/avatar/trail-tunic/fits-0-0.png"),
    require("../../../assets/avatar/trail-tunic/fits-0-1.png"),
  ],
  [
    require("../../../assets/avatar/trail-tunic/fits-1-0.png"),
    require("../../../assets/avatar/trail-tunic/fits-1-1.png"),
  ],
  [
    require("../../../assets/avatar/trail-tunic/fits-2-0.png"),
    require("../../../assets/avatar/trail-tunic/fits-2-1.png"),
  ],
];

export function trailTunicBody(
  build: number,
  pose: number,
  bodyType: number,
): KitSprite {
  if (build === 0 && pose === 0 && bodyType === 1) return trailTunicAtEase;
  const {
    region: [sx, sy, sw, sh],
    placement: [x, y, w, h],
    skinMask,
    skinReference,
  } = fits[pose][bodyType][build];
  return {
    atlas: { source: atlases[pose][bodyType], width: 966, height: 1482 },
    region: [sx, sy, sw, sh],
    placement: [x, y, w, h],
    skinMask,
    skinReference,
  };
}
