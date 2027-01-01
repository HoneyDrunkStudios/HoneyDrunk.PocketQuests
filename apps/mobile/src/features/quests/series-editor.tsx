import { DateInput } from "../../shared/date-input";
import { questActions } from "./commands/quest-actions";
import { useState } from "react";
import * as Crypto from "expo-crypto";
import { Text, View } from "react-native";
import type { Cadence, Quest, Series } from "../../shared/contracts";
import { PlannedPreview } from "./planned-preview";
import { useSession } from "../../session/session";
import { Button, Input, Label, useAppTheme } from "../../shared/ui";
/** A running schedule keeps its start unless that day has passed. */
function startingAnchor(base: Series | undefined, today: string) {
  if (!base) return today;
  return base.anchor >= today ? base.anchor : "";
}
export function SeriesEditor({
  quest,
  initial,
  onClose,
  closeLabel = "Back to quest board",
}: {
  quest: Quest;
  initial?: Series;
  onClose(): void;
  closeLabel?: string;
}) {
  const { styles } = useAppTheme();
  const { state, command, busy, pending } = useSession();
  // The schedule as it was when the editor opened. Callers may pass a live
  // value; comparing against that would hide every later change, ours included.
  const [base] = useState(initial);
  const [id] = useState(base?.id ?? Crypto.randomUUID());
  const [anchor, setAnchor] = useState(
    startingAnchor(base, state?.today ?? ""),
  );
  const [cadence, setCadence] = useState<Cadence>(base?.cadence ?? "Days");
  const [interval, setInterval] = useState(String(base?.interval ?? 1));
  const [time, setTime] = useState(base?.plannedTime ?? "");
  const [consent, setConsent] = useState(false);
  const saved = state?.schedule.series.find((s) => s.id === id);
  const loss = Math.floor(
    (quest.baseXp * (quest.penaltyPercent ?? 0) + 50) / 100,
  );
  const stale = !!saved && saved.version !== (base?.version ?? 0);
  const validAnchor =
    /^\d{4}-\d{2}-\d{2}$/.test(anchor) &&
    Number.isFinite(Date.parse(anchor)) &&
    new Date(anchor).toISOString().slice(0, 10) === anchor &&
    !!state?.today &&
    anchor >= state.today;
  const plannedTime = time.trim();
  const validTime =
    !plannedTime || /^([01]\d|2[0-3]):[0-5]\d$/.test(plannedTime);
  return (
    <View style={{ gap: 12 }}>
      <Text style={styles.subtitle}>Repeat: {quest.title}</Text>
      <Label>
        Each delivery is due at the end of its own day. Month-end and leap-day
        anchors return when possible. Existing accepted occurrences keep their
        schedule when you edit future deliveries.
      </Label>
      <Label>First delivery date</Label>
      {!validAnchor && (
        <Label>
          Choose a delivery date today or later to save this schedule.
        </Label>
      )}
      <DateInput
        accessibilityLabel="First delivery MM/DD/YYYY"
        value={anchor}
        onChangeText={setAnchor}
        style={styles.input}
      />
      <Label>Repeat every 1–999</Label>
      <Input
        accessibilityLabel="Recurrence interval"
        keyboardType="number-pad"
        value={interval}
        onChangeText={setInterval}
        style={styles.input}
      />
      {(["Days", "Weeks", "Months", "Years"] as Cadence[]).map((unit) => (
        <Button
          key={unit}
          title={unit}
          secondary={cadence !== unit}
          onPress={() => setCadence(unit)}
        />
      ))}
      <Input
        accessibilityLabel="Recurring planned time HH:mm"
        placeholder="Optional time HH:mm"
        value={time}
        error={
          validTime
            ? undefined
            : "Enter a planned time from 00:00 to 23:59 in HH:mm format."
        }
        onChangeText={setTime}
        style={styles.input}
      />
      <PlannedPreview date={anchor} time={time} />
      {loss > 0 && (
        <>
          <Label>
            Each accepted occurrence can lose up to {loss} XP from{" "}
            {state?.categories.find((c) => c.id === quest.categoryId)?.name} on
            a miss or confirmed abandonment. This can lower category
            level/global rank, stops at zero, and does not reduce other pools.
            Without separate consent, deliveries remain offers.
          </Label>
          <Button
            title={
              consent
                ? "Automatic penalty acceptance selected — revoke"
                : `Opt in to automatically accepting ${loss} XP loss per occurrence`
            }
            secondary={!consent}
            onPress={() => setConsent(!consent)}
          />
        </>
      )}
      {base?.autoAcceptPenalty && !consent && !stale && (
        <Label>
          This schedule accepts its penalty automatically. Saving turns
          automatic acceptance off unless you opt in again above.
        </Label>
      )}
      {stale && (
        <Label>Schedule saved. Return to the board to review it.</Label>
      )}
      <Button
        title={base ? "Save future schedule" : "Start recurring deliveries"}
        disabled={
          busy ||
          pending ||
          stale ||
          !validAnchor ||
          !validTime ||
          !/^\d{1,3}$/.test(interval) ||
          Number(interval) < 1
        }
        onPress={() =>
          validAnchor &&
          void command({
            action: questActions.saveSeries,
            seriesId: id,
            questId: quest.id,
            dueDate: anchor,
            cadence,
            interval: Number(interval),
            plannedTime: plannedTime || null,
            expectedRevision: base?.version ?? 0,
            confirmPenalty: consent,
            acceptedLoss: consent ? loss : undefined,
            acceptedQuest: consent ? quest : undefined,
          })
        }
      />
      <Button title={closeLabel} secondary onPress={onClose} />
    </View>
  );
}
