import { useAppearanceAutosave } from "./appearance-autosave";
import Svg from "react-native-svg";
import { AvatarSprite } from "./avatar-sprite";

import { useEffect, useState, useRef, type ComponentRef } from "react";
import {
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useAccountSnapshot, useSessionStatus } from "../../session/session";
import { developmentSignInEnabled } from "../../config/client";
import type { State } from "../../shared/contracts";
import { Button, Label, useAppTheme } from "../../shared/ui";
import { TravelerBackdrop } from "./avatar-backdrop";
import { AvatarFigure, trouserColors } from "./avatar-figure";
import { avatarItems } from "./avatar-item-data";
import {
  avatarItemAnchors,
  avatarItemFit,
  footwearSprite,
} from "./avatar-item-catalog";
import { poseTemplateFor } from "./avatar-pose-template";
import {
  AvatarFeatureTiles,
  AvatarItemThumbnail,
  LegacyAccessoryThumbnail,
} from "./avatar-option-tiles";
import { avatarPoseSlots } from "./avatar-pose-slots";
import {
  accessories,
  poses,
  relaxedPose,
  roomSlots,
  backdrops,
  scarfNames,
  scarfColors,
  availableCosmetic,
  canWear,
  decodeAvatar,
  encodeAvatar,
  hairNames,
  hairColors,
  hairStyles,
  faceNames,
  eyeShapes,
  eyeColorNames,
  jawShapes,
  buildNames,
  bodyTypeNames,
  petiteBuild,
  outfits,
  skinTones,
  starterAvatar,
  type AvatarOrdinal,
} from "./avatar-look";
import { keptTraits, randomizeAvatarSection, restoreAvatarSection, rollGroups, type RollGroup } from "./avatar-customization";
import { RollOptions } from "./avatar-roll-options";
import {
  matchingFace,
  facesForBody,
  facePresets,
  applyFacePreset,
  toggleAccessory,
  wornAccessories,
  selectAvatarItem,
  shuffleClothingPiece,
  shuffleFaceFeature,
  shuffleHairFeature,
} from "./avatar-creator-choices";

const creatorTabs = [
  "Body",
  "Face",
  "Hair",
  "Outfit",
  "Accessories",
  "Scene",
] as const;
type CreatorTab = (typeof creatorTabs)[number];
const starterLook = decodeAvatar(starterAvatar);
const creatorStarter = encodeAvatar({
  ...starterLook,
  face: matchingFace(starterLook.face, starterLook.bodyType),
});
const faceFilters = ["All", "Skin", "Eyes", "Nose", "Jaw", "Shape"] as const;
type FaceFilter = (typeof faceFilters)[number];

const creatorGuidance: Record<CreatorTab, string> = {
  Body: "Choose a body type and build.",
  Face: "Start with a preset or customize each feature.",
  Hair: "Choose a hairstyle and color.",
  Outfit: "Tap an outfit to try it on.",
  Accessories: "Add jewelry, glasses, a scarf, or earned gear.",
  Scene: "Try a different pose.",
};
type TravelerSetup = {
  draft: string | null;
  onChange(code: string): void;
  onConfirm(): void;
};

function swatchPalette(slot: AvatarOrdinal) {
  if (slot === "skin") return skinTones;
  return slot === "scarfColor" ? scarfColors : hairColors;
}
function previewOpacity(pressed: boolean) {
  return pressed ? 0.8 : 1;
}

function Wardrobe({
  state,
  setup,
  equipmentOnly = false,
}: Readonly<{
  state: State;
  setup?: TravelerSetup;
  equipmentOnly?: boolean;
}>) {
  const { styles, colors } = useAppTheme();
  const { width, height } = useWindowDimensions();
  const appearance = useAppearanceAutosave();
  const { busy, pending, offline, queuedCount } = useSessionStatus();
  const [advanceCode, setAdvanceCode] = useState<string | null>(null);
  const error = appearance.notice;
  const [section, setSection] = useState<CreatorTab>(
    equipmentOnly ? "Outfit" : "Body",
  );
  const [faceFilter, setFaceFilter] = useState<FaceFilter>("All");
  const [hairFilter, setHairFilter] = useState<"All" | "Style" | "Color">("All");
  const hairFeature = section !== "Hair" || hairFilter === "All"
    ? undefined
    : hairFilter === "Style" ? "Hair style" : "Hair color";
  const allFeatures = faceFilter === "All";
  const [clothing, setClothing] = useState<"Looks" | "Trousers" | "Boots">(
    "Looks",
  );
  // Capture on the first edit, after any offline draft has hydrated. Autosave
  // acknowledgements and a rolling undo history must not move this baseline.
  const [initialLook, setInitialLook] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [future, setFuture] = useState<string[]>([]);
  const [locks, setLocks] = useState<RollGroup[]>([]);
  const [editingLocks, setEditingLocks] = useState(false);
  const allLocked = locks.length === rollGroups.length;
  const [pickedBuild, setPickedBuild] = useState(false);
  const [zoomOverride, setZoomOverride] = useState<boolean | null>(null);
  const [editorHeight, setEditorHeight] = useState(0);
  const [previewRelaxed, setPreviewRelaxed] = useState(false);
  const optionsScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [replaceGear, setReplaceGear] = useState<number | null>(null);
  const [feedback, setFeedback] = useState("");
  const [comparing, setComparing] = useState(false);
  const saved = state.profile.avatarCode;
  const choice = setup
    ? (setup.draft ?? appearance.previewAvatar ?? saved ?? creatorStarter)
    : (appearance.previewAvatar ?? saved ?? creatorStarter);
  const look = decodeAvatar(choice);
  const bodyFaces = facesForBody(look.bodyType);
  const faceChoices = bodyFaces.includes(look.face)
    ? bodyFaces
    : [look.face, ...bodyFaces];
  const canPreviewRelaxed =
    developmentSignInEnabled &&
    !availableCosmetic(poses[relaxedPose].rewardId, state.entitlements);
  const displayedPose =
    canPreviewRelaxed && previewRelaxed ? relaxedPose : look.pose;
  const wearable = canWear(look, state.entitlements);
  const displayLook = { ...look, pose: displayedPose };
  const template = poseTemplateFor(displayLook, displayedPose);
  const anchors = avatarItemAnchors(displayLook, displayedPose, template);
  const wornItemIds = look.itemIds ?? [];
  const catalogAccessories = avatarItems.filter(
    (item) =>
      ["attachment", "wrap"].includes(avatarPoseSlots[item.slot].kind) &&
      (availableCosmetic(item.rewardId, state.entitlements) ||
        wornItemIds.includes(item.id)) &&
      avatarItemFit(item, displayLook, displayedPose, anchors, template),
  );
  const wornCatalogAccessories = catalogAccessories.filter((item) =>
    wornItemIds.includes(item.id),
  );
  const detail =
    section === "Outfit" && clothing !== "Looks" ? clothing : undefined;
  const feature = section === "Face" && !allFeatures ? faceFilter : undefined;
  const restoreGroup = hairFeature ?? feature ?? detail ?? (section === "Outfit" ? "Clothing" : section);
  const restoredCode = initialLook && restoreAvatarSection(choice, initialLook, restoreGroup);
  const restoreLabel = hairFeature ?? (feature === "Shape" ? "Face shape" : (feature ?? detail ?? section));
  const zoomed =
    zoomOverride ?? (section === "Face" || section === "Hair" || !!detail);
  const availableHeight = editorHeight || height - 100;
  const compact = availableHeight < 565;
  const previewSize = Math.max(
    112,
    Math.min(300, availableHeight * (compact ? 0.28 : 0.35)),
  );
  const compareCode = comparing ? history.at(-1) : undefined;
  const { changeAvatar: saveAvatar } = appearance;
  const onConfirm = setup?.onConfirm;
  useEffect(() => {
    if (
      advanceCode !== null &&
      advanceCode === choice &&
      advanceCode === saved &&
      !busy &&
      !pending &&
      queuedCount === 0 &&
      !error
    )
      onConfirm?.();
  }, [
    advanceCode,
    choice,
    saved,
    busy,
    pending,
    queuedCount,
    error,
    onConfirm,
  ]);
  const resetTools = () => {
    setReplaceGear(null);
    setFeedback("");
    setComparing(false);
  };
  const changeAvatar = (code: string) => {
    resetTools();
    const next = decodeAvatar(code);
    if (look.itemIds !== undefined && next.itemIds === undefined)
      next.itemIds = [];
    for (const slot of ["room", ...roomSlots] as const) next[slot] = look[slot];
    const codeToApply = encodeAvatar(next);
    if (setup) setup.onChange(codeToApply);
    else saveAvatar(codeToApply);
  };
  const preview = (code: string) => {
    resetTools();
    if (code !== choice) {
      setInitialLook((start) => start ?? choice);
      setHistory((previous) => [...previous.slice(-19), choice]);
      setFuture([]);
      changeAvatar(code);
    }
    setAdvanceCode(null);
  };
  const shuffle = (all: boolean) => {
    if (!all && hairFeature) {
      preview(encodeAvatar(shuffleHairFeature(look, hairFeature)));
      return;
    }
    if (!all && feature) {
      preview(encodeAvatar(shuffleFaceFeature(look, feature)));
      return;
    }
    if (!all && detail) {
      const next = shuffleClothingPiece(look, detail, detail === "Boots" ? boots : dyes);
      preview(encodeAvatar(next));
      return;
    }
    const group = section === "Outfit" ? "Clothing" : section;
    const next = decodeAvatar(
      randomizeAvatarSection(
        choice,
        all ? "All" : group,
        state.entitlements,
        all ? keptTraits(locks) : {},
      ),
    );
    if (!saved && section === "Body" && !all)
      next.face = matchingFace(next.face, next.bodyType);
    if (section === "Body" || all) setPickedBuild(true);
    if (section === "Scene") setPreviewRelaxed(false);
    preview(encodeAvatar(next));
    setZoomOverride(null);
  };
  const lookWithChoice = (slot: AvatarOrdinal, value: number) => {
    const next = { ...look, [slot]: value };
    if (!saved && slot === "bodyType" && value !== look.bodyType)
      next.face = matchingFace(next.face, next.bodyType);
    if (slot === "bodyType" && value !== look.bodyType && setup && !pickedBuild)
      next.build = value === 1 ? petiteBuild : 1;
    return next;
  };
  const choose = (slot: AvatarOrdinal, value: number) => {
    if (slot === "pose") setPreviewRelaxed(false);
    if (slot === "build") setPickedBuild(true);
    preview(encodeAvatar(lookWithChoice(slot, value)));
  };
  const outlineChoices = (slot: AvatarOrdinal, names: string[]) =>
    names.map((name, index) => ({
      name,
      look: { ...lookWithChoice(slot, index), pose: displayedPose },
      selected: index === look[slot],
      choose: () => choose(slot, index),
    }));
  const options = (title: string, slot: AvatarOrdinal, names: string[]) => (
    <View style={{ gap: 8 }}>
      {!(compact && hairFeature === "Hair color") && (
        <Text accessibilityRole="header" style={styles.subtitle}>
          {title}
        </Text>
      )}
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={title}
        style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
      >
        {names.map((name, index) => (
          <Pressable
            key={name}
            accessibilityRole="radio"
            aria-checked={look[slot] === index}
            accessibilityState={{
              checked: look[slot] === index,
            }}
            accessibilityLabel={`${look[slot] === index ? "Selected: " : ""}${title}: ${name}`}
            onPress={() => choose(slot, index)}
            style={({ pressed }) => ({
              minHeight: 48,
              minWidth: 48,
              paddingVertical: 10,
              paddingHorizontal:
                slot === "skin" || slot === "hairColor" || slot === "scarfColor"
                  ? 10
                  : 14,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: colors.gold,
              backgroundColor:
                look[slot] === index ? colors.gold : colors.paper,
              opacity: previewOpacity(pressed),
            })}
          >
            {(slot === "skin" ||
              slot === "hairColor" ||
              slot === "scarfColor") && (
              <View
                accessible={false}
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 13,
                  borderWidth: 1,
                  borderColor: colors.line,
                  backgroundColor: swatchPalette(slot)[index],
                }}
              />
            )}
            {slot !== "skin" &&
              slot !== "hairColor" &&
              slot !== "scarfColor" && (
                <Text
                  style={[
                    styles.text,
                    {
                      color:
                        look[slot] === index ? colors.onGold : colors.green,
                    },
                  ]}
                >
                  {name}
                </Text>
              )}
          </Pressable>
        ))}
      </View>
    </View>
  );
  const wardrobe = () => (
    <View style={{ gap: 8 }}>
      <Text accessibilityRole="header" style={styles.subtitle}>
        Complete outfits
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {outfits.map((item, index) => {
          const unlocked = availableCosmetic(item.rewardId, state.entitlements);
          if (!unlocked) return null;
          const reward = state.entitlements.find(
            (entry) => entry.id === item.rewardId,
          );
          return (
            <View
              key={item.name}
              style={{
                gap: 4,
                flexBasis: "30%",
                maxWidth: "32%",
                flexGrow: 1,
              }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: look.outfit === index }}
                accessibilityLabel={`${look.outfit === index ? "Selected preview: " : ""}${item.name}`}
                onPress={() => choose("outfit", index)}
                style={({ pressed }) => ({
                  minHeight: 120,
                  borderWidth: look.outfit === index ? 2 : 1,
                  borderColor:
                    look.outfit === index ? colors.ochre : colors.line,
                  borderRadius: 12,
                  padding: 8,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  backgroundColor:
                    look.outfit === index ? colors.card : colors.paper,
                  opacity: pressed ? 0.8 : 1,
                })}
              >
                <View aria-hidden pointerEvents="none">
                  <AvatarFigure
                    code={encodeAvatar({
                      ...displayLook,
                      outfit: index,
                      accessory: 0,
                      extra: 0,
                      itemIds: look.itemIds?.filter((id) =>
                        avatarItems.some(
                          (item) =>
                            item.id === id &&
                            (item.slot === "nose" ||
                              item.slot === "shoes" ||
                              item.slot === "pants"),
                        ),
                      ),
                    })}
                    size={108}
                  />
                </View>
                <Text
                  style={[styles.text, { fontSize: 13, textAlign: "center" }]}
                >
                  {item.name}
                </Text>
              </Pressable>
              {item.rewardId && (
                <Label style={styles.muted}>
                  Unlocked by {reward?.name ?? "the matching reward"}.
                </Label>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
  const dyes = avatarItems.filter(
    (item) =>
      item.trouserDye && availableCosmetic(item.rewardId, state.entitlements),
  );
  const chosenDye = dyes.find((item) => wornItemIds.includes(item.id));
  const boots = avatarItems.filter(
    (item) =>
      item.footwear !== undefined &&
      availableCosmetic(item.rewardId, state.entitlements),
  );
  const chosenBoots = boots.find((item) => wornItemIds.includes(item.id));
  const shuffleTarget = detail === "Trousers" ? "dye" : restoreLabel.toLowerCase();
  const canChooseBackdrop =
    backdrops.filter((item) =>
      availableCosmetic(item.rewardId, state.entitlements),
    ).length > 1;
  const backdropOptions = canChooseBackdrop && (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel="Background"
      style={{ gap: 10 }}
    >
      <Text accessibilityRole="header" style={styles.subtitle}>
        Choose a background
      </Text>
      {backdrops.map((item, index) =>
        availableCosmetic(item.rewardId, state.entitlements) ? (
          <Pressable
            key={item.name}
            accessibilityRole="radio"
            aria-checked={look.backdrop === index}
            accessibilityLabel={item.name}
            accessibilityState={{ checked: look.backdrop === index }}
            onPress={() => choose("backdrop", index)}
            style={({ pressed }) => ({
              minHeight: 48,
              padding: 12,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: colors.gold,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor:
                look.backdrop === index ? colors.gold : colors.paper,
              opacity: pressed ? 0.8 : 1,
            })}
          >
            <Text
              style={[
                styles.text,
                {
                  fontFamily: "QuestSansBold",
                  color: look.backdrop === index ? colors.onGold : colors.ink,
                },
              ]}
            >
              {item.name}
            </Text>
          </Pressable>
        ) : null,
      )}
      <Label style={styles.muted}>
        More backgrounds unlock through quest rewards.
      </Label>
    </View>
  );

  const selectedAccessories = wornAccessories(look);
  const wearAccessory = (index: number, replace?: number) => {
    const next = toggleAccessory(look, index, replace);
    if (!next) {
      optionsScroll.current?.scrollTo?.({ y: 0, animated: false });
      setReplaceGear(index);
      setFeedback("");
      return;
    }
    const displaced = selectedAccessories.find(
      (id) => id !== index && !wornAccessories(next).includes(id),
    );
    preview(encodeAvatar(next));
    if (displaced)
      setFeedback(
        accessories[index].name +
          " replaced " +
          accessories[displaced].name +
          ".",
      );
    setZoomOverride(index === 4);
  };
  const tabs = equipmentOnly ? creatorTabs.slice(3) : creatorTabs;
  const nextSection = creatorTabs[creatorTabs.indexOf(section) + 1];
  const waitingForSave = advanceCode !== null && !error;
  const chooseSection = (name: CreatorTab) => {
    resetTools();
    if (section === name)
      optionsScroll.current?.scrollTo?.({ y: 0, animated: false });
    setSection(name);
    setFaceFilter("All");
    setHairFilter("All");
    setClothing("Looks");
    setZoomOverride(null);
  };
  const tabButtons = tabs.map((name) => (
    <Pressable
      key={name}
      accessibilityRole="tab"
      aria-selected={section === name}
      accessibilityState={{ selected: section === name }}
      onPress={() => chooseSection(name)}
      style={{
        minHeight: 44,
        flexBasis: width < 610 && !compact ? "30%" : undefined,
        flexGrow: 1,
        alignItems: "center",
        paddingHorizontal: compact ? 12 : 4,
        justifyContent: "center",
        borderRadius: 12,
        backgroundColor: section === name ? colors.green : colors.card,
      }}
    >
      <Text
        style={[
          styles.text,
          {
            color: section === name ? colors.onGold : colors.ink,
            fontWeight: section === name ? "700" : "400",
          },
        ]}
      >
        {name}
      </Text>
    </Pressable>
  ));
  const saveStatus = (
    <View accessibilityLiveRegion="polite" style={{ gap: 4 }}>
      <Label style={styles.muted}>
        {appearance.notice || (offline ? "Offline editing" : "Changes save automatically.")}
      </Label>
      {appearance.failed && (
        <Button title="Retry appearance save" secondary onPress={appearance.retry} />
      )}
    </View>
  );
  if (!appearance.draftReady)
    return !setup && appearance.notice
      ? saveStatus
      : <Label>{appearance.notice || "Opening your traveler…"}</Label>;
  return (
    <View
      testID="avatar-creator"
      onLayout={(event) => setEditorHeight(event.nativeEvent.layout.height)}
      style={{ flex: 1, minHeight: 0, gap: compact ? 5 : 8 }}
    >
      <View
        testID="creator-preview"
        style={{
          height: previewSize,
          overflow: "hidden",
          borderRadius: 18,
          backgroundColor: colors.card,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <TravelerBackdrop
          avatarCode={compareCode ?? choice}
          width={Math.min(width - 32, 748)}
          height={previewSize}
        />
        <AvatarFigure
          code={compareCode ?? encodeAvatar(displayLook)}
          creatorCloseUp={zoomed && !detail}
          garmentFocus={zoomed ? detail : undefined}
          size={previewSize}
        />
        {!equipmentOnly && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Randomize options"
            accessibilityState={{ expanded: editingLocks }}
            aria-expanded={editingLocks}
            accessibilityHint={locks.length + " groups locked"}
            onPress={() => {
              resetTools();
              setEditingLocks(!editingLocks);
            }}
            style={{
              position: "absolute", bottom: 8, left: 8, minHeight: 44, minWidth: 52,
              justifyContent: "center", alignItems: "center", paddingHorizontal: 10,
              backgroundColor: locks.length || editingLocks ? colors.green : colors.paper,
              borderRadius: 14,
            }}
          >
            <Text style={[styles.text, {fontSize:13, color:locks.length || editingLocks ? colors.onGold : colors.green}]}>
              {locks.length ? "Locks · " + locks.length : "Locks"}
            </Text>
          </Pressable>
        )}
        {history.length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: comparing }}
            accessibilityLabel={
              comparing ? "Show current look" : "Compare previous look"
            }
            onPress={() => setComparing(!comparing)}
            style={{
              position: "absolute",
              left: 8,
              top: 8,
              minHeight: 44,
              justifyContent: "center",
              paddingHorizontal: 10,
              borderRadius: 14,
              backgroundColor: comparing ? colors.green : colors.paper,
            }}
          >
            <Text
              style={[
                styles.text,
                {
                  fontSize: 13,
                  color: comparing ? colors.onGold : colors.green,
                },
              ]}
            >
              {comparing ? "Previous" : "Compare"}
            </Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            zoomed
              ? "Show full traveler"
              : detail
                ? "Zoom in on " + detail.toLowerCase()
                : "Zoom in on face"
          }
          onPress={() => setZoomOverride(!zoomed)}
          style={{
            position: "absolute",
            right: 8,
            ...(detail && zoomed ? { top: 8 } : { bottom: 8 }),
            minHeight: 44,
            paddingHorizontal: 9,
            justifyContent: "center",
            borderRadius: 12,
            backgroundColor: colors.paper,
          }}
        >
          <Text style={styles.text}>
            {zoomed ? "Full body" : detail ? detail + " view" : "Face close-up"}
          </Text>
        </Pressable>
      </View>
      {editingLocks ? (
        <RollOptions
          locks={locks}
          setLocks={setLocks}
          roll={() => shuffle(true)}
          close={() => setEditingLocks(false)}
        />
      ) : (
      <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={"Shuffle " + shuffleTarget}
          onPress={() => shuffle(false)}
          style={{
            flex: 1,
            minHeight: 46,
            paddingHorizontal: 4,
            backgroundColor: colors.green,
            justifyContent: "center",
            alignItems: "center",
            borderRadius: 14,
          }}
        >
          <Text
            style={[
              styles.text,
              {
                fontFamily: "QuestSansBold",
                fontSize: 14,
                color: colors.onGold,
                textAlign: "center",
              },
            ]}
          >
            {compact && hairFeature
              ? "Shuffle " + hairFilter.toLowerCase()
              : section === "Accessories"
                ? "Shuffle gear"
                : "Shuffle " + shuffleTarget}
          </Text>
        </Pressable>
        {!equipmentOnly && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={allLocked ? "Unlock features" : "Randomize"}
            accessibilityHint={allLocked ? "Open locks to choose what can change" : "Shuffle unlocked features"}
            onPress={() => allLocked ? setEditingLocks(true) : shuffle(true)}
            style={{
              minHeight: 46,
              paddingHorizontal: compact ? 4 : 8,
              justifyContent: "center",
              alignItems: "center",
              borderRadius: 14,
              backgroundColor: colors.card,
            }}
          >
            <Text style={[styles.text, { fontSize: 14, color: colors.green }]}>
              {allLocked ? "Unlock" : "Randomize"}
            </Text>
          </Pressable>
        )}
        {history.length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Undo"
            style={{
              minHeight: 46,
              minWidth: 44,
              justifyContent: "center",
              alignItems: "center",
              backgroundColor: colors.card,
              borderRadius: 12,
            }}
            onPress={() => {
              setFuture((previous) => [...previous.slice(-19), choice]);
              changeAvatar(history.at(-1)!);
              setHistory((previous) => previous.slice(0, -1));
              setAdvanceCode(null);
            }}
          >
            <Text style={[styles.text, { fontSize: 14, color: colors.green }]}>
              Undo
            </Text>
          </Pressable>
        )}
        {future.length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Redo"
            style={{
              minHeight: 46,
              minWidth: 44,
              justifyContent: "center",
              alignItems: "center",
              backgroundColor: colors.card,
              borderRadius: 12,
            }}
            onPress={() => {
              setHistory((previous) => [...previous.slice(-19), choice]);
              changeAvatar(future.at(-1)!);
              setFuture((previous) => previous.slice(0, -1));
              setAdvanceCode(null);
            }}
          >
            <Text style={[styles.text, { fontSize: 14, color: colors.green }]}>
              Redo
            </Text>
          </Pressable>
        )}
      </View>
      {compact ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, flexShrink: 0 }}
          contentContainerStyle={{ gap: 4 }}
        >
          {tabButtons}
        </ScrollView>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
          {tabButtons}
        </View>
      )}
      {section === "Hair" && (
        <View style={{ flexDirection: "row", gap: 4 }}>
          {(["All", "Style", "Color"] as const).map((part) => {
            const active = hairFilter === part;
            const value = part === "Style"
              ? hairStyles[look.hairStyle]
              : hairNames[look.hairColor];
            const title = part === "All" ? "all hair" : "hair " + part.toLowerCase();
            return (
              <Pressable
                key={part}
                accessibilityRole="button"
                accessibilityLabel={"Show " + title}
                accessibilityValue={part === "All" ? undefined : { text: value }}
                accessibilityState={{ selected: active }}
                onPress={() => {
                  setHairFilter(part);
                  setComparing(false);
                  optionsScroll.current?.scrollTo?.({ y: 0, animated: false });
                }}
                style={{
                  flex: part === "All" ? 1 : 2,
                  minWidth: 44,
                  minHeight: 48,
                  alignItems: "center",
                  justifyContent: "center",
                  borderBottomWidth: active ? 3 : 1,
                  borderBottomColor: active ? colors.ochre : colors.line,
                }}
              >
                <Text style={[styles.text, { fontFamily: active ? "QuestSansBold" : "QuestSans" }]}>
                  {part}
                </Text>
                {part !== "All" && (
                  <Text style={[styles.muted, { textAlign: "center" }]}>{value}</Text>
                )}
              </Pressable>
            );
          })}
        </View>
      )}
      {section === "Outfit" && (
        <View style={{ flexDirection: "row", gap: 6 }}>
          {(["Looks", "Trousers", "Boots"] as const).map((part) => {
            const active = part === clothing;
            return (
              <Pressable
                key={part}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={part}
                onPress={() => {
                  setClothing(part);
                  setZoomOverride(null);
                  setComparing(false);
                }}
                style={{
                  flex: 1,
                  alignItems: "center",
                  justifyContent: "center",
                  minHeight: 44,
                  borderBottomWidth: active ? 3 : 1,
                  borderBottomColor: active ? colors.ochre : colors.line,
                }}
              >
                <Text
                  style={[
                    styles.text,
                    {
                      fontSize: 15,
                      color: active ? colors.ink : colors.green,
                      fontFamily: active ? "QuestSansBold" : "QuestSans",
                    },
                  ]}
                >
                  {part}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      <ScrollView
        key={section === "Outfit" ? clothing : section}
        ref={optionsScroll}
        testID="creator-options"
        style={{ flex: 1, minHeight: 0 }}
        contentContainerStyle={{
          gap: feature || hairFeature ? 6 : 16,
          paddingTop: feature || hairFeature ? 4 : 8,
          paddingBottom: 24,
        }}
        keyboardShouldPersistTaps="handled"
      >
        {setup && section !== "Hair" && (section !== "Face" || allFeatures) && (
          <Label style={styles.muted}>{creatorGuidance[section]}</Label>
        )}
        {section === "Body" && (
          <>
            <AvatarFeatureTiles
              title="Body type"
              focus="body"
              choices={outlineChoices("bodyType", bodyTypeNames)}
            />
            <AvatarFeatureTiles
              title="Build"
              focus="body"
              compact
              choices={outlineChoices("build", buildNames)}
            />
          </>
        )}
        {section === "Face" && (
          <>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
              {faceFilters.map((filter) => {
                const active = filter === faceFilter;
                return (
                  <Pressable
                    key={filter}
                    accessibilityRole="button"
                    accessibilityLabel={
                      filter === "All"
                        ? "Show all face features"
                        : "Show " + (filter === "Shape" ? "face shape" : filter.toLowerCase())
                    }
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      setFaceFilter(filter);
                      setComparing(false);
                      optionsScroll.current?.scrollTo?.({ y: 0, animated: false });
                    }}
                    style={({ pressed }) => ({
                      flexGrow: 1,
                      minWidth: 44,
                      minHeight: 44,
                      paddingHorizontal: 4,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 12,
                      backgroundColor: active ? colors.green : colors.card,
                      opacity: previewOpacity(pressed),
                    })}
                  >
                    <Text
                      style={[
                        styles.text,
                        {
                          fontSize: 14,
                          color: active ? colors.onGold : colors.ink,
                          fontWeight: active ? "700" : "400",
                        },
                      ]}
                    >
                      {filter}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {allFeatures && (
              <>
                <AvatarFeatureTiles
                  title="Face presets"
                  focus="portrait"
                  choices={facePresets.map((preset) => {
                    const next = applyFacePreset(look, preset);
                    return {
                      name: preset.name,
                      look: { ...next, pose: displayedPose },
                      selected: encodeAvatar(next) === encodeAvatar(look),
                      choose: () => preview(encodeAvatar(next)),
                    };
                  })}
                />
                <Label style={styles.muted}>
                  Presets change skin, eyes, nose, jaw and face shape.
                </Label>
              </>
            )}
            {(allFeatures || faceFilter === "Skin") &&
              options(
                "Skin tone",
                "skin",
                skinTones.map((_, index) => "Tone " + (index + 1)),
              )}
            {(allFeatures || faceFilter === "Eyes") && (
              <>
                <AvatarFeatureTiles
                  title="Eyes"
                  focus="eyes"
                  choices={eyeShapes.map((name, eyeShape) => ({
                    name,
                    look: { ...displayLook, eyeShape },
                    selected: eyeShape === look.eyeShape,
                    choose: () => choose("eyeShape", eyeShape),
                  }))}
                />
                <AvatarFeatureTiles
                  title="Eye color"
                  focus="iris"
                  choices={eyeColorNames.map((name, eyeColor) => ({
                    name,
                    look: { ...displayLook, eyeColor },
                    selected: eyeColor === look.eyeColor,
                    choose: () => choose("eyeColor", eyeColor),
                  }))}
                />
              </>
            )}
            {(allFeatures || faceFilter === "Nose") && (
              <AvatarFeatureTiles
                title="Nose"
                focus="nose"
                choices={[
                  { name: "Preset", id: undefined },
                  ...avatarItems.filter((item) => item.slot === "nose"),
                ].map(({ name, id }) => ({
                  name,
                  look: selectAvatarItem(displayLook, "nose", id),
                  selected: id
                    ? wornItemIds.includes(id)
                    : !avatarItems.some(
                        (item) =>
                          item.slot === "nose" && wornItemIds.includes(item.id),
                      ),
                  choose: () =>
                    preview(encodeAvatar(selectAvatarItem(look, "nose", id))),
                }))}
              />
            )}
            {(allFeatures || faceFilter === "Jaw") && (
              <AvatarFeatureTiles
                title="Jaw"
                focus="jaw"
                choices={outlineChoices("jaw", jawShapes)}
              />
            )}
            {(allFeatures || faceFilter === "Shape") && (
              <>
                <Text accessibilityRole="header" style={styles.subtitle}>
                  Face shape
                </Text>
                <View
                  accessibilityRole="radiogroup"
                  accessibilityLabel="Face"
                  style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}
                >
                  {faceChoices.map((index) => (
                    <Pressable
                      key={index}
                      accessibilityRole="radio"
                      accessibilityLabel={
                        (look.face === index ? "Selected: " : "") +
                        "Face: " +
                        faceNames[index]
                      }
                      accessibilityState={{
                        checked: look.face === index,
                      }}
                      onPress={() => choose("face", index)}
                      style={{
                        minWidth: 100,
                        flexGrow: 1,
                        alignItems: "center",
                        padding: 10,
                        borderRadius: 12,
                        borderWidth: 2,
                        borderColor:
                          look.face === index ? colors.ochre : colors.line,
                        backgroundColor: colors.card,
                      }}
                    >
                      <View pointerEvents="none" aria-hidden>
                        <AvatarFigure
                          code={encodeAvatar({
                            ...look,
                            face: index,
                            pose: displayedPose,
                            hairStyle: 7,
                            accessory: 0,
                            extra: 0,
                          })}
                          portrait
                          size={90}
                        />
                      </View>
                      <Text style={styles.text}>{faceNames[index]}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}
          </>
        )}
        {section === "Hair" && (
          <>
            {hairFilter !== "Color" && (
              <AvatarFeatureTiles
                title="Hair style"
                focus="portrait"
                smallPortrait={compact}
                choices={outlineChoices("hairStyle", hairStyles)}
              />
            )}
            {hairFilter !== "Style" && options("Hair color", "hairColor", hairNames)}
          </>
        )}
        {section === "Outfit" && (
          <>
            {clothing === "Trousers" && (
              <View style={{ gap: 8 }}>
                {!(compact && offline) && (
                  <Text accessibilityRole="header" style={styles.subtitle}>
                    Trouser color
                  </Text>
                )}
                <View style={{ flexDirection: "row", gap: 6 }}>
                  {[
                    { id: undefined, name: "Original", trouserDye: undefined },
                    ...dyes,
                  ].map(({ id, name, trouserDye }) => {
                    const selected = chosenDye?.id === id;
                    return (
                      <Pressable
                        key={name}
                        accessibilityRole="button"
                        accessibilityLabel={name + " trousers"}
                        accessibilityState={{ selected }}
                        onPress={() => {
                          preview(
                            encodeAvatar(selectAvatarItem(look, "pants", id)),
                          );
                        }}
                        style={{
                          flex: 1,
                          minHeight: 54,
                          paddingVertical: 6,
                          alignItems: "center",
                          justifyContent: "center",
                          borderRadius: 12,
                          borderWidth: selected ? 2 : 1,
                          borderColor: selected ? colors.ochre : colors.line,
                          backgroundColor: selected
                            ? colors.card
                            : colors.paper,
                          gap: 4,
                        }}
                      >
                        <View
                          style={{
                            width: 38,
                            height: 25,
                            borderRadius: 5,
                            backgroundColor: trouserDye
                              ? trouserColors[trouserDye]
                              : look.outfit === 0
                                ? "#533e35"
                                : "#785c4f",
                          }}
                        />
                        <Text style={[styles.text, { fontSize: 13 }]}>
                          {name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Label style={styles.muted}>
                  Original follows the outfit. Dyes stay on when you change
                  looks.
                </Label>
              </View>
            )}
            {clothing === "Looks" && wardrobe()}
            {clothing === "Boots" && (
              <View style={{ gap: 8 }}>
                <Text accessibilityRole="header" style={styles.subtitle}>
                  Footwear
                </Text>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {[
                    {
                      id: undefined,
                      name: "Match outfit",
                      footwear: look.outfit,
                    },
                    ...boots,
                  ].map(({ id, name, footwear }) => {
                    const selected = chosenBoots?.id === id;
                    return (
                      <Pressable
                        key={name}
                        accessibilityRole="button"
                        accessibilityLabel={name}
                        accessibilityState={{ selected }}
                        onPress={() =>
                          preview(
                            encodeAvatar(selectAvatarItem(look, "shoes", id)),
                          )
                        }
                        style={{
                          flex: 1,
                          alignItems: "center",
                          padding: 6,
                          borderRadius: 12,
                          borderWidth: selected ? 2 : 1,
                          borderColor: selected ? colors.ochre : colors.line,
                          backgroundColor: selected
                            ? colors.card
                            : colors.paper,
                        }}
                      >
                        <Svg
                          aria-hidden
                          width="100%"
                          height={42}
                          viewBox="65 700 270 90"
                        >
                          <AvatarSprite
                            sprite={footwearSprite(
                              footwear ?? look.outfit,
                              displayLook,
                              displayedPose,
                            )}
                          />
                        </Svg>
                        <Text
                          style={[
                            styles.text,
                            { fontSize: 13, textAlign: "center" },
                          ]}
                        >
                          {name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}
          </>
        )}
        {section === "Accessories" && (
          <>
            <Text accessibilityRole="header" style={styles.subtitle}>
              Accessories
            </Text>
            <Label accessibilityLiveRegion="polite" style={styles.muted}>
              {feedback || "Tap to wear, replace or remove gear."}
            </Label>
            {replaceGear !== null &&
              availableCosmetic(
                accessories[replaceGear].rewardId,
                state.entitlements,
              ) && (
                <View style={{ gap: 8 }}>
                  <Text style={styles.subtitle}>
                    Wear {accessories[replaceGear].name} instead of…
                  </Text>
                  {selectedAccessories.map((id) => (
                    <Button
                      key={id}
                      secondary
                      title={"Replace " + accessories[id].name}
                      onPress={() => wearAccessory(replaceGear, id)}
                    />
                  ))}
                  <Button
                    secondary
                    title="Cancel swap"
                    onPress={() => setReplaceGear(null)}
                  />
                </View>
              )}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {accessories.slice(1).map((item, offset) => {
                const index = offset + 1;
                if (!availableCosmetic(item.rewardId, state.entitlements))
                  return null;
                const checked = selectedAccessories.includes(index);
                const replacement = !checked && !toggleAccessory(look, index);
                return (
                  <Pressable
                    key={item.name}
                    accessibilityRole="checkbox"
                    accessibilityLabel={item.name}
                    aria-checked={checked}
                    accessibilityState={{ checked }}
                    accessibilityHint={
                      replacement
                        ? "Choose which accessory to replace"
                        : undefined
                    }
                    onPress={() => wearAccessory(index)}
                    style={{
                      minHeight: 52,
                      flexBasis: "46%",
                      flexGrow: 1,
                      padding: 8,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                      borderRadius: 12,
                      borderWidth: 2,
                      borderColor: checked ? colors.ochre : colors.line,
                      backgroundColor: checked ? colors.card : colors.paper,
                    }}
                  >
                    <LegacyAccessoryThumbnail
                      look={displayLook}
                      index={index}
                    />
                    <Text style={[styles.text, { flex: 1 }]}>
                      {checked ? "✓ " : ""}
                      {item.name}
                    </Text>
                  </Pressable>
                );
              })}
              {catalogAccessories.map((item) => {
                const checked = wornItemIds.includes(item.id);
                const unlocked = availableCosmetic(
                  item.rewardId,
                  state.entitlements,
                );
                const reward = state.entitlements.find(
                  (entry) => entry.id === item.rewardId,
                );
                const requirement =
                  item.rewardId === "PQ-RANK-E"
                    ? "Earn Rank E"
                    : reward
                      ? `Earn ${reward.name}`
                      : "Earn the matching reward";
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="checkbox"
                    accessibilityLabel={item.name}
                    accessibilityHint={unlocked ? undefined : requirement}
                    aria-checked={checked}
                    accessibilityState={{
                      checked,
                      disabled: !unlocked && !checked,
                    }}
                    disabled={!unlocked && !checked}
                    onPress={() => {
                      preview(
                        encodeAvatar(
                          selectAvatarItem(
                            look,
                            item.slot,
                            checked ? undefined : item.id,
                          ),
                        ),
                      );
                      setZoomOverride(item.slot === "earrings");
                    }}
                    style={{
                      minHeight: 52,
                      flexBasis: "46%",
                      flexGrow: 1,
                      padding: 8,
                      flexDirection: "row",
                      gap: 6,
                      alignItems: "center",
                      borderRadius: 12,
                      borderWidth: 2,
                      borderColor: checked ? colors.ochre : colors.line,
                      backgroundColor: checked ? colors.card : colors.paper,
                    }}
                  >
                    <AvatarItemThumbnail item={item} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.text}>
                        {checked ? "✓ " : ""}
                        {item.name}
                      </Text>
                      {!unlocked && (
                        <Text style={styles.muted}>{requirement}</Text>
                      )}
                    </View>
                  </Pressable>
                );
              })}
            </View>
            {(selectedAccessories.length > 0 ||
              wornCatalogAccessories.length > 0) && (
              <Button
                title="Remove accessories"
                secondary
                onPress={() =>
                  preview(
                    encodeAvatar({
                      ...look,
                      accessory: 0,
                      extra: 0,
                      itemIds: look.itemIds?.filter(
                        (id) =>
                          !catalogAccessories.some((item) => item.id === id),
                      ),
                    }),
                  )
                }
              />
            )}
            {selectedAccessories.includes(5) &&
              options("Scarf color", "scarfColor", scarfNames)}
          </>
        )}
        {section === "Scene" && (
          <>
            <AvatarFeatureTiles
              title="Pose"
              focus="body"
              choices={poses.flatMap((item, pose) => {
                if (availableCosmetic(item.rewardId, state.entitlements))
                  return [
                    {
                      name: item.name,
                      label: item.name,
                      look: { ...displayLook, pose },
                      selected: displayedPose === pose,
                      choose: () => choose("pose", pose),
                    },
                  ];
                if (pose !== relaxedPose || !canPreviewRelaxed) return [];
                return [
                  {
                    name: "Relaxed preview",
                    label: previewRelaxed
                      ? "Return to equipped pose"
                      : "Preview Relaxed stance",
                    look: { ...displayLook, pose },
                    selected: previewRelaxed,
                    choose: () => setPreviewRelaxed(!previewRelaxed),
                  },
                ];
              })}
            />
            {canPreviewRelaxed && (
              <Label style={styles.muted}>
                {previewRelaxed
                  ? "Previewing Relaxed stance. Your equipped pose stays saved."
                  : "Try the locked pose in this preview."}
              </Label>
            )}
            {backdropOptions}
          </>
        )}
        {restoredCode && restoredCode !== encodeAvatar(look) &&
          canWear(decodeAvatar(restoredCode), state.entitlements) && (
          <Button
            title={"Restore starting " + restoreLabel.toLowerCase()}
            secondary
            onPress={() => preview(restoredCode)}
          />
        )}
        {!wearable && (
          <Label>
            This item is no longer available. Choose something you own.
          </Label>
        )}
        {offline && setup && (
          <Label>Reconnect when you’re ready to save your traveler.</Label>
        )}
      </ScrollView>
      {setup ? (
        <View style={{ flexDirection: "row", alignItems: "stretch", gap: 8 }}>
          {nextSection && (
            <View style={{ flex: 1 }}>
              <Button
                title={`Next: ${nextSection}`}
                secondary
                onPress={() => chooseSection(nextSection)}
              />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Button
              title={waitingForSave ? "Saving traveler…" : "Use this traveler"}
              loading={waitingForSave}
              disabled={
                !wearable ||
                offline ||
                busy ||
                pending ||
                queuedCount > 0 ||
                waitingForSave
              }
              onPress={() => {
                if (choice === saved) setup.onConfirm();
                else {
                  setAdvanceCode(choice);
                  saveAvatar(choice, true);
                }
              }}
            />
          </View>
        </View>
      ) : null}
      </>
      )}
      {!setup && (!editingLocks || appearance.notice) && saveStatus}
    </View>
  );
}
export function AvatarEditor({
  setup,
  equipmentOnly = false,
}: Readonly<{ setup?: TravelerSetup; equipmentOnly?: boolean }> = {}) {
  const { state } = useAccountSnapshot();
  const { appearanceOwnerId } = useSessionStatus();
  return state ? (
    <Wardrobe
      key={appearanceOwnerId}
      state={state}
      setup={setup}
      equipmentOnly={equipmentOnly}
    />
  ) : null;
}
