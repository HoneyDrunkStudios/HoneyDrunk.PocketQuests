import { useState } from "react";
import { Text, View } from "react-native";
import type { Quest } from "../../shared/contracts";
import { useSession } from "../../session/session";
import { Button, Card, Label, useAppTheme } from "../../shared/ui";
import { questActions } from "./commands/quest-actions";
import { eligible } from "./quest-rules";
import { QuestRewards } from "./quest-rewards";
import {
  QuestAcceptancePlan,
  type AcceptancePlan,
} from "./quest-acceptance-plan";
import { QuestEditor } from "./quest-editor";
import { planInputError } from "./quest-plan";
import { SeriesEditor } from "./series-editor";

export function AvailableQuestDetails({
  quest,
  initialDate,
  onBack,
}: Readonly<{
  quest: Quest;
  initialDate: string;
  onBack(): void;
}>) {
  const { styles } = useAppTheme();
  const { catalog, state, command, busy, pending } = useSession();
  const [plan, setPlan] = useState<AcceptancePlan>({
    date: initialDate,
    time: "",
    unscheduled: false,
  });
  const [consent, setConsent] = useState<Quest | null>(null);
  const [mode, setMode] = useState<"edit" | "recurrence" | null>(null);
  const confirmed = JSON.stringify(consent) === JSON.stringify(quest);
  const hasPenalty = (quest.penaltyPercent ?? 0) > 0;
  const loss = Math.floor(
    (quest.baseXp * (quest.penaltyPercent ?? 0) + 50) / 100,
  );
  const definition = state?.definitions.find(
    (item) => item.quest.id === quest.id,
  );
  const locked = !state || !eligible(quest, state);
  const today = state?.today ?? "";
  const dueDate = plan.date || today;
  const plannedTime = plan.time.trim();
  // The same rules as the plan editor: a rejected Start would otherwise sit in
  // the recovery list and hold back every later change.
  const planError = plan.unscheduled
    ? null
    : planInputError(dueDate, plannedTime, today);
  if (mode === "edit" && definition)
    return (
      <QuestEditor
        initial={definition}
        closeLabel="Back to quest details"
        onClose={() => setMode(null)}
      />
    );
  if (mode === "recurrence")
    return (
      <SeriesEditor
        quest={quest}
        initial={state?.schedule.series.find(
          (s) => s.quest.id === quest.id && !s.stopped,
        )}
        closeLabel="Back to quest details"
        onClose={() => setMode(null)}
      />
    );
  return (
    <View style={{ gap: 12 }}>
      <Text style={styles.muted}>
        {catalog?.categories.find((item) => item.id === quest.categoryId)?.name}
      </Text>
      <Text accessibilityRole="header" style={styles.title}>
        {quest.title}
      </Text>
      <Label>
        Available to pick up · Rank {quest.rank} · {quest.effort} · {quest.baseXp} XP
      </Label>
      <Card>
        <Text accessibilityRole="header" style={styles.subtitle}>
          Complete when
        </Text>
        <Label>{quest.criterion}</Label>
        {quest.description ? <Label>{quest.description}</Label> : null}
      </Card>
      <QuestAcceptancePlan
        plan={plan}
        error={planError}
        today={today}
        zone={state?.zone ?? ""}
        onChange={(next) => {
          if (next.date !== plan.date || next.unscheduled !== plan.unscheduled)
            setConsent(null);
          setPlan(next);
        }}
      />
      {hasPenalty && (
        <Card>
          <Text accessibilityRole="header" style={styles.subtitle}>
            Penalty terms
          </Text>
          <Label>
            On a miss or confirmed abandonment: up to {loss} category XP loss.
            Category level/global rank may fall. Zero floor, no debt, no
            other-pool loss. A due day is required.
          </Label>
          <Button
            title={
              confirmed
                ? "Penalty terms confirmed"
                : `Confirm penalty terms: ${quest.title}`
            }
            secondary
            onPress={() => setConsent(quest)}
          />
        </Card>
      )}
      {locked && (
        <Label>
          This quest requires higher skill or category levels before you can
          start it.
        </Label>
      )}
      <Button
        title={`Start: ${quest.title}`}
        loading={busy}
        disabled={
          busy ||
          pending ||
          locked ||
          planError !== null ||
          (hasPenalty && (plan.unscheduled || !confirmed))
        }
        onPress={() =>
          void command({
            action: questActions.accept,
            questId: quest.id,
            dueDate: plan.unscheduled ? null : dueDate,
            plannedTime: plan.unscheduled ? null : plannedTime || null,
            confirmPenalty: confirmed,
            acceptedQuest: confirmed ? quest : undefined,
            acceptedLoss: confirmed ? loss : undefined,
          })
        }
      />
      <Button
        title={`Set recurrence: ${quest.title}`}
        secondary
        onPress={() => setMode("recurrence")}
      />
      <Card>
        <Text accessibilityRole="header" style={styles.subtitle}>
          Completion rewards
        </Text>
        <QuestRewards quest={quest} catalog={catalog} state={state} />
        <Label>
          Separate progress pools, not extra overall XP. Rewards are confirmed
          after completion.
        </Label>
      </Card>
      {quest.isCustom && definition && (
        <>
          <Button
            title={`Edit: ${quest.title}`}
            secondary
            onPress={() => setMode("edit")}
          />
          <Label>
            Archiving stops new use and recurrence. Existing history remains.
          </Label>
          <Button
            title={`Archive definition: ${quest.title}`}
            secondary
            disabled={busy || pending}
            onPress={() =>
              void command({
                action: questActions.archiveDefinition,
                questId: quest.id,
                expectedRevision: definition.revision,
              })
            }
          />
        </>
      )}
      <Button title="Back to available quests" secondary onPress={onBack} />
    </View>
  );
}
