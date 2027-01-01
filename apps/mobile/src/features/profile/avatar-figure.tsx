import { useId, type ReactNode } from "react";
import { Platform, View } from "react-native";
import Svg, {
  ClipPath,
  Defs,
  FeColorMatrix,
  Filter,
  G,
  Path,
  Rect,
  Ellipse,
  RadialGradient,
  Stop,
} from "react-native-svg";
import {
  decodeAvatar,
  frontPose,
  scarfColors,
  type AvatarLook,
} from "./avatar-look";
import { avatarRig, kitBody } from "./avatar-kit";
import {
  bodySkinSprite,
  eyeballSprite,
  faceEyeSprite,
  faceSprite,
} from "./avatar-materials";
import { AvatarSprite } from "./avatar-sprite";
import { AvatarGlasses } from "./avatar-glasses";
import { ankleY, avatarItemLayers } from "./avatar-item-catalog";
import {
  avatarBadgeFrame,
  creatorAvatarFrame,
  fittedGear,
  headRegistration,
  innerCurls,
  throatShadow,
  fittedScarf,
  fittedScarfLining,
  fullAvatarFrame,
  fullAvatarScale,
  jawBodyMask,
  scarfMasks,
} from "./avatar-fit";
import {
  poseAnatomy,
  poseGlassesFit,
  poseHairFit,
  posePartLayers,
  poseScarfFit,
  poseTemplateFor,
  type PoseTemplate,
} from "./avatar-pose-template";

function TemplateBody({
  template,
  look,
  wardrobe,
  children,
}: Readonly<{
  template: PoseTemplate;
  look: AvatarLook;
  wardrobe: ReturnType<typeof posePartLayers>["wardrobe"];
  children?: ReactNode;
}>) {
  const { arms, head } = poseAnatomy(template, look);
  return (
    <G dataSet={{ template: template.id }}>
      {wardrobe.map(({ slot, sprite }) => (
        <AvatarSprite key={slot} sprite={sprite} />
      ))}
      {children}
      <AvatarSprite sprite={arms} />
      <AvatarSprite sprite={head} />
    </G>
  );
}

function BodySprite({
  look,
  pose,
  children,
}: Readonly<{ look: AvatarLook; pose: number; children?: ReactNode }>) {
  const { outfit, build, bodyType, skin } = look;
  return (
    <>
      <AvatarSprite sprite={kitBody(outfit, build, pose, bodyType)} />
      {children}
      <AvatarSprite
        sprite={bodySkinSprite(skin, outfit, build, pose, bodyType)}
      />
    </>
  );
}

function Attachments({
  layers,
}: Readonly<{ layers?: ReturnType<typeof avatarItemLayers>["front"] }>) {
  return layers?.map((sprite, index) => (
    <G
      key={index}
      transform={sprite.rotation && `rotate(${sprite.rotation.join(" ")})`}
    >
      <AvatarSprite sprite={sprite} />
    </G>
  ));
}

/** Draw the registered layers for either a matched pose template or a legacy kit. */
export function AvatarFigure({
  code,
  portrait = false,
  creatorCloseUp = false,
  jawCloseUp = false,
  garmentFocus,
  size = 300,
  pose = "relaxed",
  itemIds,
}: Readonly<{
  code?: string | null;
  portrait?: boolean;
  creatorCloseUp?: boolean;
  jawCloseUp?: boolean;
  garmentFocus?: "Trousers" | "Boots";
  size?: number;
  pose?: "neutral" | "relaxed";
  itemIds?: readonly string[];
}>) {
  const look = decodeAvatar(code);
  const poseIndex = pose === "neutral" ? 0 : look.pose;
  const template = poseTemplateFor(look, poseIndex);
  const equippedItems = itemIds ?? look.itemIds;
  const partLayers =
    template || equippedItems?.length
      ? avatarItemLayers(look, poseIndex, template, equippedItems)
      : undefined;
  const bodyAttachments = <Attachments layers={partLayers?.underArms} />;
  const anatomy = template && poseAnatomy(template, look);
  const face = template
    ? undefined
    : faceSprite(look.face, poseIndex, look.skin, look.jaw);
  const eyes = anatomy
    ? anatomy.lids
    : faceEyeSprite(look.face, poseIndex, look.skin, look.eyeShape);
  const eyeballs =
    anatomy?.eyes ??
    eyeballSprite(look.face, poseIndex, look.eyeShape, look.eyeColor);
  const hair = poseHairFit(look, poseIndex, template);
  const scarf =
    look.accessory === 5 || look.extra === 2
      ? template
        ? poseScarfFit(template)
        : fittedScarf(look, poseIndex)
      : null;
  const id = `avatar-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const scarfId = `${id}-scarf-${look.scarfColor}`;
  const boots = partLayers?.footwear;
  const trousers = portrait ? undefined : partLayers?.trousers;
  const dyedFabric = trousers && (
    <G clipPath={`url(#${id}-fabric)`}>
      <AvatarSprite sprite={trousers.sprite} filter={`url(#${id}-dye)`} />
    </G>
  );
  const bodyFitId = `${id}-jaw-fit`;
  const filterUnits =
    Platform.OS === "android" ? "userSpaceOnUse" : "objectBoundingBox";
  const colorSpace =
    Platform.OS === "web" ? { colorInterpolationFilters: "sRGB" } : {};
  const gear = fittedGear(look);
  const head = headRegistration(look, poseIndex);
  const headTransform = template
    ? undefined
    : `translate(${head.x} ${head.y}) scale(${head.scale})`;
  const shade = throatShadow(look, poseIndex);
  const rearHair = hair?.rear && (
    <G transform={headTransform}>
      <AvatarSprite {...hair.rear} />
    </G>
  );
  const { cranialCenterX, soleY } = avatarRig;
  const scale = fullAvatarScale(look.build);
  // Frame the real join with the adjoining garment. Keep the same rig scale
  // for every build so the cuff and sole stay in shot on petite travelers.
  // The chin and its collar share the same crop in all three jaw tiles.
  const frame = jawCloseUp
    ? [164, 155, 72, 54]
    : garmentFocus === "Boots"
      ? [45, 490, 310, 310]
      : garmentFocus === "Trousers"
        ? [48, 334, 304, 466]
        : creatorCloseUp
          ? creatorAvatarFrame
          : portrait
            ? avatarBadgeFrame
            : fullAvatarFrame;
  const width =
    jawCloseUp || creatorCloseUp || garmentFocus
      ? size * (frame[2] / frame[3])
      : portrait
        ? size
        : size * 0.55;
  const transform =
    !portrait && !creatorCloseUp && !jawCloseUp && !garmentFocus && scale !== 1
      ? `translate(${cranialCenterX} ${soleY}) scale(${scale}) translate(-${cranialCenterX} -${soleY})`
      : undefined;
  return (
    <View
      testID="traveler-avatar"
      accessible
      accessibilityRole="image"
      accessibilityLabel="Your customizable traveler avatar"
      style={{
        width,
        alignSelf: "center",
        height: size,
        alignItems: "center",
        overflow: "hidden",
        borderRadius: jawCloseUp
          ? 6
          : portrait && !creatorCloseUp
            ? size / 2
            : creatorCloseUp
              ? 0
              : 20,
      }}
    >
      <Svg width={width} height={size} viewBox={frame.join(" ")}>
        <Defs>
          {trousers && (
            <>
              <ClipPath id={id + "-fabric"}>
                <Path d={trousers.path} />
              </ClipPath>
              <Filter
                id={id + "-dye"}
                {...colorSpace}
                filterUnits={filterUnits}
                x="-10%"
                y="-10%"
                width="120%"
                height="120%"
              >
                <FeColorMatrix
                  type="matrix"
                  values={clothMatrix(trouserColors[trousers.dye], 2.55)}
                />
              </Filter>
            </>
          )}
          {boots && (
            <ClipPath id={id + "-cuffs"}>
              <Rect x={0} y={0} width={400} height={ankleY + 1} />
            </ClipPath>
          )}
          {!template && (
            <RadialGradient id={id + "-chin"} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#32191b" stopOpacity={0.46} />
              <Stop offset="0.48" stopColor="#32191b" stopOpacity={0.32} />
              <Stop offset="1" stopColor="#32191b" stopOpacity={0} />
            </RadialGradient>
          )}
          {!template && (
            <ClipPath id={bodyFitId}>
              <Path d={jawBodyMask(look, poseIndex)} />
            </ClipPath>
          )}
          {scarf && look.scarfColor > 0 && (
            <Filter
              id={scarfId}
              {...colorSpace}
              filterUnits={filterUnits}
              x="-10%"
              y="-10%"
              width="120%"
              height="120%"
            >
              <FeColorMatrix
                type="matrix"
                values={clothMatrix(scarfColors[look.scarfColor])}
              />
            </Filter>
          )}
        </Defs>
        <G transform={transform}>
          <Attachments layers={partLayers?.rear} />
          {gear && look.accessory === 3 && <AvatarSprite {...gear} />}
          {scarf && (
            <AvatarSprite
              sprite={fittedScarfLining(scarf)}
              filter={look.scarfColor > 0 ? `url(#${scarfId})` : undefined}
            />
          )}
          {scarf && (
            <AvatarSprite
              sprite={scarf}
              mask={scarfMasks.rear}
              filter={look.scarfColor > 0 ? `url(#${scarfId})` : undefined}
            />
          )}
          {!template &&
            poseIndex !== frontPose &&
            look.hairStyle === 1 &&
            hair?.rear && (
              <G transform={headTransform}>
                <AvatarSprite
                  sprite={innerCurls(hair.rear.sprite)}
                  mask={hair.rear.mask}
                />
              </G>
            )}
          {template && rearHair}
          <G
            id={`${id}-body`}
            clipPath={template ? undefined : `url(#${bodyFitId})`}
          >
            <G clipPath={boots ? "url(#" + id + "-cuffs)" : undefined}>
              {template && partLayers ? (
                <TemplateBody
                  template={template}
                  look={look}
                  wardrobe={partLayers.wardrobe}
                >
                  {dyedFabric}
                  {bodyAttachments}
                </TemplateBody>
              ) : (
                <BodySprite look={look} pose={poseIndex}>
                  {dyedFabric}
                  {bodyAttachments}
                </BodySprite>
              )}
            </G>
            {!template && <Ellipse {...shade} fill={`url(#${id}-chin)`} />}
            {boots && <AvatarSprite sprite={boots} />}
          </G>
          {gear && look.accessory !== 3 && <AvatarSprite {...gear} />}
          {!template && rearHair}
          {scarf && (
            <AvatarSprite
              sprite={scarf}
              mask={scarfMasks.front}
              filter={look.scarfColor > 0 ? `url(#${scarfId})` : undefined}
            />
          )}
          <G transform={headTransform}>
            <G id={`${id}-face`}>
              {face && <AvatarSprite sprite={face} />}
              {partLayers?.features.map((sprite, index) => (
                <AvatarSprite key={index} sprite={sprite} />
              ))}
              {eyes && <AvatarSprite sprite={eyes} />}
              <AvatarSprite sprite={eyeballs} />
            </G>
            {(look.accessory === 4 || look.extra === 1) && (
              <AvatarGlasses
                face={look.face}
                pose={poseIndex}
                alignment={template && poseGlassesFit(template)}
              />
            )}
          </G>
          <Attachments layers={partLayers?.front} />
          {hair && (
            <G id={`${id}-hair-layer`} transform={headTransform}>
              <AvatarSprite {...hair.front} />
            </G>
          )}
        </G>
      </Svg>
    </View>
  );
}
// Midtone swatches. Multiply the luminance of the original fabric so the
// seams, folds and reflected light survive on every body and pose.
export const trouserColors = {
  indigo: "#39577c",
  pine: "#3c6857",
  wine: "#83404c",
};
function clothMatrix(color: string, gain = 1) {
  const channels = [1, 3, 5].map(
    (offset) =>
      (Number.parseInt(color.slice(offset, offset + 2), 16) * gain) / 255,
  );
  return (
    channels
      .map(
        (channel) =>
          `${0.299 * channel} ${0.587 * channel} ${0.114 * channel} 0 0`,
      )
      .join(" ") + " 0 0 0 1 0"
  );
}
/** The exact worn torso, without substituting an unrelated face or gear. */
export function OutfitPreview({
  code,
  size = 88,
  itemIds,
}: Readonly<{ code: string; size?: number; itemIds?: readonly string[] }>) {
  const look = decodeAvatar(code);
  const template = poseTemplateFor(look, look.pose);
  return (
    <View aria-hidden pointerEvents="none">
      <Svg width={size} height={size} viewBox="60 218 280 240">
        {template ? (
          <TemplateBody
            template={template}
            look={look}
            wardrobe={
              avatarItemLayers(
                look,
                look.pose,
                template,
                itemIds ?? look.itemIds,
              ).wardrobe
            }
          />
        ) : (
          <BodySprite look={look} pose={look.pose} />
        )}
      </Svg>
    </View>
  );
}
