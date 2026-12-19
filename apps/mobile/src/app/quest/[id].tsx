import { Page } from "../../session/session-page";
import { questActions } from "../../features/quests/commands/quest-actions";
import { Link, Redirect, useLocalSearchParams } from "expo-router";
import { Text } from "react-native";
import { useSession } from "../../session/session";
import { Button, Label, useAppTheme } from "../../shared/ui";
import type { State } from "../../shared/contracts";
import {
  QuestCompletionActions,
  QuestCompletionCriterion,
  QuestOccurrenceRewards,
} from "../../features/quests/quest-detail-content";
import { DefinitionManagement } from "../../features/quests/definition-management";
import { GiveUpQuest } from "../../features/quests/give-up-quest";
import { QuestPlanEditor } from "../../features/quests/quest-plan-editor";
const lost = (state: State | null, id: string) =>
  state?.penalties.find((p) => p.occurrenceId === id)?.actualLoss;
/** What the quest has cost, or what missing or giving it up would cost. */
function PenaltyNote({
  item,
  loss,
  category,
}: Readonly<{
  item: State["occurrences"][number];
  loss: number | undefined;
  category: string | undefined;
}>) {
  const from = category ?? "its category";
  if (loss != null)
    return (
      <Label>
        This quest cost {loss} XP from {from}.
      </Label>
    );
  const locked = item.occurrence.lifecycle?.lockedLoss;
  const open = item.status === "Active" || item.status === "Frozen";
  if (locked == null || !open) return null;
  return (
    <Label>
      Missing or giving up this quest takes {locked} XP from {from}, never
      below zero.
    </Label>
  );
}
export default function QuestDetails() {
  const { styles } = useAppTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, catalog, command, busy, pending, signedIn } = useSession();
  const item = state?.occurrences.find((o) => o.occurrence.id === id);
  const category = catalog?.categories.find(
    (c) => c.id === item?.occurrence.quest.categoryId,
  )?.name;
  const offerLoss = item
    ? Math.floor(
        (item.occurrence.quest.baseXp *
          (item.occurrence.quest.penaltyPercent ?? 0) +
          50) /
          100,
      )
    : 0;
  if (!signedIn && !busy) return <Redirect href="/sign-in" />;
  if (!state && busy)
    return (
      <Page>
        <Label>Loading your quest.</Label>
      </Page>
    );
  if (!item)
    return (
      <Page>
        <Label>Quest unavailable. Sign in to its account and refresh.</Label>
        <Link href="/(tabs)/board" style={styles.text}>
          Back to quests
        </Link>
      </Page>
    );
  return (
    <Page>
      <Text style={styles.muted}>{category}</Text>
      <Text accessibilityRole="header" style={styles.title}>
        {item.occurrence.quest.title}
      </Text>
      <Label>
        {item.status} · Rank {item.occurrence.quest.rank} ·{" "}
        {item.occurrence.quest.effort}
      </Label>
      <QuestCompletionCriterion quest={item.occurrence.quest} />
      <QuestCompletionActions key={`completion:${id}`} item={item} />
      {item.pendingCompletion && (
        <Label>
          {item.pendingTimingVerification
            ? "Recorded on this device, pending timing verification. Reconnecting alone cannot confirm this completion or its rewards."
            : "Recorded on this device. Rewards will be confirmed when synchronized."}
        </Label>
      )}
      <QuestOccurrenceRewards item={item} catalog={catalog} state={state} />
      {item.planned && (
        <Label>
          Planned: {item.planned.resolved}, {item.planned.instant}
          {item.planned.adjusted
            ? " (adjusted to the next valid clock time)"
            : item.planned.repeated
              ? " (first occurrence of the repeated time)"
              : ""}
          .
        </Label>
      )}
      <PenaltyNote item={item} loss={lost(state, id)} category={category} />
      {item.status === "Frozen" && (
        <Button
          title="Resume this quest"
          disabled={busy || pending}
          onPress={() =>
            void command({
              action: questActions.resumeOccurrence,
              occurrenceId: id,
            })
          }
        />
      )}
      {item.status === "Offered" && (
        <>
          <Label>
            {offerLoss > 0
              ? `This repeating quest is waiting for you. If you accept it and then miss it or give it up, you lose up to ${offerLoss} XP from ${category ?? "its category"}, never below zero. Nothing is lost unless you accept.`
              : "This repeating quest is waiting for you."}
          </Label>
          <Button
            title="Accept this quest"
            disabled={busy || pending}
            onPress={() =>
              void command({
                action: questActions.acceptOffer,
                occurrenceId: id,
                confirmPenalty: true,
                acceptedQuest: item.occurrence.quest,
                acceptedLoss: offerLoss,
              })
            }
          />
        </>
      )}
      {item.canUndo && (
        <Button
          title="Undo this completion"
          secondary
          disabled={busy || pending}
          onPress={() =>
            void command({
              action: questActions.undo,
              occurrenceId: id,
              completionId: item.completion!.id,
            })
          }
        />
      )}
      <QuestPlanEditor key={id} item={item} />
      <Text accessibilityRole="header" style={styles.subtitle}>
        Linked goal and steps
      </Text>
      {item.occurrence.parentId ? (
        <Link
          href={{
            pathname: "/quest/[id]",
            params: { id: item.occurrence.parentId },
          }}
          style={styles.text}
        >
          Parent:{" "}
          {
            state?.occurrences.find(
              (o) => o.occurrence.id === item.occurrence.parentId,
            )?.occurrence.quest.title
          }
        </Link>
      ) : (
        item.occurrence.quest.effort !== "Large" &&
        state?.occurrences
          .filter(
            (o) =>
              o.occurrence.quest.effort === "Large" &&
              (o.status === "Active" || o.status === "Frozen"),
          )
          .map((parent) => (
            <Button
              key={parent.occurrence.id}
              title={`Link to ${parent.occurrence.quest.title}`}
              disabled={busy || pending}
              onPress={() =>
                void command({
                  action: questActions.link,
                  occurrenceId: id,
                  parentId: parent.occurrence.id,
                })
              }
            />
          ))
      )}
      {state?.occurrences
        .filter((o) => o.occurrence.parentId === id)
        .map((step) => (
          <Link
            key={step.occurrence.id}
            href={{
              pathname: "/quest/[id]",
              params: { id: step.occurrence.id },
            }}
            style={styles.text}
          >
            {step.occurrence.quest.title}: {step.status}
          </Link>
        ))}
      <Label>
        A step and its Large goal are finished separately. Linking them is only
        a reminder: it gives no XP and never finishes the goal for you.
      </Label>
      <DefinitionManagement
        key={item.occurrence.quest.id}
        questId={item.occurrence.quest.id}
      />
      {(item.status === "Active" || item.status === "Frozen") && (
        <GiveUpQuest key={`give-up:${id}`} item={item} />
      )}
      <Link href="/(tabs)" push style={styles.text}>
        Back to Home
      </Link>
    </Page>
  );
}
