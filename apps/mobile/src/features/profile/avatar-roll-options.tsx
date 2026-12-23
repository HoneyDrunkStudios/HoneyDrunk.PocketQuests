import { Pressable, ScrollView, Text, View } from "react-native";
import { Button, Label, useAppTheme } from "../../shared/ui";
import { rollGroups, type RollGroup } from "./avatar-customization";

const captions: Record<RollGroup, [string, string]> = {
  Body: ["Body", "Body type and build"],
  Face: ["Face", "Body type, skin, eyes, jaw and face shape"],
  Hair: ["Hair", "Style and color"],
  Clothing: ["Outfit", "Base outfit"],
  Accessories: ["Accessories", "Gear and scarf color"],
};

export function RollOptions({
  locks,
  setLocks,
  roll,
  close,
}: Readonly<{
  locks: readonly RollGroup[];
  setLocks: (groups: RollGroup[]) => void;
  roll: () => void;
  close: () => void;
}>) {
  const { styles, colors } = useAppTheme();
  return (
    <View style={{ flex: 1, minHeight: 0, gap: 8 }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: 8, paddingBottom: 12 }}
      >
        <Text accessibilityRole="header" style={styles.subtitle}>
          Keep when randomizing
        </Text>
        <Label>
          Lock your favorites for this visit. You can still edit or shuffle them
          directly.
        </Label>
        {rollGroups.map((group) => {
          const locked = locks.includes(group);
          const [name, details] = captions[group];
          return (
            <Pressable
              key={group}
              accessibilityRole="checkbox"
              accessibilityLabel={"Lock " + name.toLowerCase()}
              accessibilityHint={details}
              accessibilityState={{ checked: locked }}
              aria-checked={locked}
              onPress={() =>
                setLocks(
                  locked
                    ? locks.filter((entry) => entry !== group)
                    : [...locks, group],
                )
              }
              style={{
                flexDirection: "row",
                alignItems: "center",
                minHeight: 54,
                gap: 10,
                borderWidth: 1,
                borderRadius: 14,
                paddingVertical: 8,
                paddingHorizontal: 12,
                backgroundColor: locked ? colors.green : colors.card,
                borderColor: locked ? colors.green : colors.line,
              }}
            >
              <View style={{ flex: 1, gap: 1 }}>
                <Text
                  style={[
                    styles.text,
                    {
                      fontFamily: "QuestSansBold",
                      color: locked ? colors.onGold : colors.ink,
                    },
                  ]}
                >
                  {name}
                </Text>
                <Text
                  style={[
                    styles.muted,
                    {
                      fontSize: 13,
                      color: locked ? colors.onGold : colors.muted,
                    },
                  ]}
                >
                  {details}
                </Text>
              </View>
              <Text
                style={[
                  styles.text,
                  {
                    fontSize: 14,
                    color: locked ? colors.onGold : colors.green,
                  },
                ]}
              >
                {locked ? "Locked" : "Shuffle"}
              </Text>
            </Pressable>
          );
        })}
        <Label>
          Scene, room and individually equipped pieces stay in place on every
          roll.
        </Label>
        {locks.length > 0 && (
          <Button title="Unlock all" secondary onPress={() => setLocks([])} />
        )}
      </ScrollView>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Button title="Done" secondary onPress={close} />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            title="Randomize"
            disabled={locks.length === rollGroups.length}
            onPress={roll}
          />
        </View>
      </View>
    </View>
  );
}
