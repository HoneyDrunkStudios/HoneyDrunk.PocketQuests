import { useState } from "react";
import { questActions } from "./commands/quest-actions";
import { useSession } from "../../session/session";
import type { OccurrenceView } from "../../shared/contracts";
import { Button, Label } from "../../shared/ui";

/** Giving up is rare, so it sits last, asks first and states the cost plainly. */
export function GiveUpQuest({ item }: Readonly<{ item: OccurrenceView }>) {
  const { catalog, command, busy, pending } = useSession();
  const [asking, setAsking] = useState(false);
  const loss = item.occurrence.lifecycle?.lockedLoss ?? 0;
  const category =
    catalog?.categories.find((c) => c.id === item.occurrence.quest.categoryId)
      ?.name ?? "its category";
  if (!asking)
    return (
      <Button
        title="Give up this quest"
        secondary
        onPress={() => setAsking(true)}
      />
    );
  return (
    <>
      <Label>
        {loss > 0
          ? `Giving up earns nothing and takes ${loss} XP from ${category}, never below zero.`
          : "Giving up earns nothing and costs nothing."}
      </Label>
      <Button
        title={loss > 0 ? `Give up and lose ${loss} XP` : "Yes, give up"}
        secondary
        disabled={busy || pending}
        onPress={() =>
          void command({
            action: questActions.abandon,
            occurrenceId: item.occurrence.id,
            confirmPenalty: true,
            acceptedLoss: item.occurrence.lifecycle?.lockedLoss ?? undefined,
          })
        }
      />
      <Button title="Keep this quest" onPress={() => setAsking(false)} />
    </>
  );
}
