import { Pressable, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { useAppTheme } from "../../shared/ui";
import type { AvatarItem } from "./avatar-item-catalog";
import { AvatarFeaturePreview } from "./avatar-feature-preview";
import { AvatarFigure } from "./avatar-figure";
import {
  encodeAvatar,
  eyeColors,
  hairStyles,
  avatarItemsById,
  frontPose,
  type AvatarLook,
} from "./avatar-look";
import { AvatarSprite } from "./avatar-sprite";
import { AvatarGlasses } from "./avatar-glasses";
import { fittedGear, fittedScarf } from "./avatar-fit";
import { AvatarShapePreview } from "./avatar-shape-preview";

type FeatureChoice = {
  name: string;
  look: AvatarLook;
  selected: boolean;
  label?: string;
  choose(): void;
};

export function AvatarFeatureTiles({
  title,
  focus,
  choices,
  compact = focus === "iris",
  smallPortrait = false,
}: Readonly<{
  title: string;
  focus: "body" | "eyes" | "jaw" | "iris" | "nose" | "portrait";
  choices: readonly FeatureChoice[];
  compact?: boolean;
  smallPortrait?: boolean;
}>) {
  const { styles, colors } = useAppTheme();
  return (
    <View style={{ gap: 8 }}>
      {!smallPortrait && (
        <Text accessibilityRole="header" style={styles.subtitle}>
          {title}
        </Text>
      )}
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={title}
        style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
      >
        {choices.map(({ name, look, selected, label, choose }) => (
          <Pressable
            key={name}
            accessibilityRole="radio"
            aria-checked={selected}
            accessibilityLabel={
              label ?? `${selected ? "Selected: " : ""}${title}: ${name}`
            }
            accessibilityState={{ checked: selected }}
            onPress={choose}
            style={({ pressed }) => ({
              flexBasis: compact ? "23%" : "29%",
              flexGrow: compact ? 0 : 1,
              minWidth: compact ? 64 : 90,
              minHeight: compact ? 62 : 76,
              alignItems: "center",
              justifyContent: "center",
              gap: 4,
              paddingVertical: 6,
              borderRadius: 12,
              borderWidth: 2,
              borderColor: selected ? colors.ochre : colors.line,
              backgroundColor: selected ? colors.card : colors.paper,
              opacity: pressed ? 0.8 : 1,
            })}
          >
            {focus === "iris" ? (
              <View pointerEvents="none" aria-hidden>
                <Svg width={34} height={34} viewBox="0 0 34 34">
                  <Circle
                    cx={17}
                    cy={17}
                    r={13}
                    fill={eyeColors[look.eyeColor]}
                    stroke={colors.line}
                    strokeWidth={1}
                  />
                </Svg>
              </View>
            ) : focus === "portrait" ? (
              <View pointerEvents="none" aria-hidden>
                <AvatarFigure
                  code={encodeAvatar({ ...look, accessory: 0, extra: 0 })}
                  portrait
                  size={smallPortrait ? 54 : 76}
                />
              </View>
            ) : focus === "nose" || focus === "eyes" ? (
              <AvatarFeaturePreview look={look} focus={focus} />
            ) : focus === "jaw" ? (
              <View pointerEvents="none" aria-hidden>
                <AvatarFigure
                  code={encodeAvatar({
                    ...look,
                    accessory: 0,
                    extra: 0,
                    hairStyle: hairStyles.length - 1,
                    itemIds: look.itemIds?.filter(
                      (id) => avatarItemsById.get(id)?.slot === "nose",
                    ),
                  })}
                  jawCloseUp
                  size={60}
                />
              </View>
            ) : (
              <AvatarShapePreview look={look} />
            )}
            <Text
              style={[
                styles.text,
                { fontSize: 13, textAlign: "center", paddingHorizontal: 3 },
              ]}
            >
              {name}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function AvatarItemThumbnail({ item }: Readonly<{ item: AvatarItem }>) {
  const part = item.variants[0]?.parts[0];
  const sprite =
    part &&
    ("layers" in part
      ? part.layers[0]?.sprite
      : "sprite" in part
        ? part.sprite
        : undefined);
  if (!sprite) return null;
  return (
    <View
      pointerEvents="none"
      accessible={false}
      aria-hidden
      testID="accessory-thumbnail"
    >
      <Svg width={36} height={36} viewBox={sprite.placement.join(" ")}>
        <AvatarSprite sprite={sprite} />
      </Svg>
    </View>
  );
}

export function LegacyAccessoryThumbnail({
  look,
  index,
}: {
  look: AvatarLook;
  index: number;
}) {
  const sprite =
    index === 5
      ? fittedScarf(look, frontPose)
      : fittedGear({ ...look, accessory: index })?.sprite;
  return (
    <View
      pointerEvents="none"
      accessible={false}
      aria-hidden
      testID="accessory-thumbnail"
    >
      {index === 4 ? (
        <Svg width={36} height={36} viewBox="0 0 56 36">
          <AvatarGlasses
            face={look.face}
            pose={frontPose}
            alignment={{ left: [15, 18], right: [41, 18], radius: 11 }}
          />
        </Svg>
      ) : sprite ? (
        <Svg width={36} height={36} viewBox={sprite.placement.join(" ")}>
          <AvatarSprite sprite={sprite} />
        </Svg>
      ) : null}
    </View>
  );
}
