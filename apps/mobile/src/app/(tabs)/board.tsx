import { useLocalSearchParams, useRouter } from "expo-router";
import { QuestBoard, type BoardView } from "../../features/quests/quest-board";

export default function Board() {
  const { view } = useLocalSearchParams<{ view?: string }>();
  const router = useRouter();
  const selected: BoardView | undefined =
    view === "Active" || view === "Completed" || view === "Available"
      ? view
      : undefined;
  return (
    <QuestBoard
      initialView={selected}
      onViewChange={(view) => router.setParams({ view })}
    />
  );
}
