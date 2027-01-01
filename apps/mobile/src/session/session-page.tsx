import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppTheme } from "../shared/ui";
import { SessionRecovery } from "./session-recovery";
export function Page({
  children,
  header,
  scroll = true,
}: {
  children: React.ReactNode;
  header?: React.ReactNode;
  scroll?: boolean;
}) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  if (!scroll)
    return (
      <View style={{ flex: 1, backgroundColor: colors.paper }}>
        <View
          style={{
            flex: 1,
            minHeight: 0,
            width: "100%",
            maxWidth: 780,
            alignSelf: "center",
            paddingHorizontal: 16,
            paddingTop: 8,
            paddingBottom: Math.max(insets.bottom, 12),
            gap: 8,
          }}
        >
          {header}
          <SessionRecovery compact />
          {children}
        </View>
      </View>
    );
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
      contentInsetAdjustmentBehavior={header ? "never" : "automatic"}
      style={{ flex: 1, backgroundColor: colors.paper }}
      contentContainerStyle={{
        padding: 16,
        paddingTop: header ? 0 : 20,
        paddingBottom: Math.max(insets.bottom, 20) + 24,
        gap: header ? 6 : 10,
        width: "100%",
        maxWidth: 780,
        alignSelf: "center",
      }}
    >
      {header}
      <SessionRecovery />
      {children}
    </ScrollView>
  );
}
