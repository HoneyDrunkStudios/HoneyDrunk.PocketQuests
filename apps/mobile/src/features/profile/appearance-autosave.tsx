import { Platform, Text, View } from "react-native";
import { Button, useAppTheme } from "../../shared/ui";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  useAccountSnapshot,
  useSessionActions,
  useSessionStatus,
} from "../../session/session";
import { questActions } from "../quests/commands/quest-actions";
import type { State } from "../../shared/contracts";
import { canWear, decodeAvatar, starterAvatar } from "./avatar-look";
import { useAvatarDraft } from "./use-avatar-draft";

type Field = "avatarCode" | "badgeId" | "frameId";
type Edits = {
  owner: string;
  avatarCode?: string;
  badgeId?: string | null;
  frameId?: string | null;
};
type Appearance = {
  previewAvatar?: string;
  avatarCode: string;
  badgeId: string | null;
  frameId: string | null;
  notice: string;
  failed: boolean;
  draftReady: boolean;
  changeAvatar(code: string, immediate?: boolean): void;
  changeReward(kind: "Badge" | "Frame", id: string | null): void;
  retry(): void;
};
const AppearanceContext = createContext<Appearance | null>(null);
const appearanceFields = ["avatarCode", "badgeId", "frameId"] as const;

function nextAppearanceChange(
  draft: Edits | null,
  profile: State["profile"] | undefined,
) {
  if (!profile) return null;
  for (const field of appearanceFields) {
    const value = draft?.[field];
    if (value !== undefined && value !== (profile[field] ?? null))
      return { field, value };
  }
  return null;
}

function canSaveAppearance(
  state: State | null,
  field: Field | undefined,
  value: string | null,
) {
  if (!state) return false;
  if (field === "avatarCode")
    return canWear(decodeAvatar(value), state.entitlements);
  if (value === null) return true;
  const kind = field === "badgeId" ? "Badge" : "Frame";
  return state.entitlements.some(
    (item) => item.id === value && item.earned && item.kind === kind,
  );
}

function appearanceNotice(
  key: string | null,
  wearable: boolean,
  offline: boolean,
  failed: boolean,
) {
  if (!key) return "";
  if (!wearable)
    return "This item is no longer available. Choose something you own.";
  if (offline)
    return "Appearance changes are previewed on this device. Reconnect to save them.";
  if (failed) return "Your appearance changes have not saved. Please retry.";
  return "";
}

/** Three cosmetic fields, one quiet single-flight writer. Drafts survive screen navigation. */
export function AppearanceAutosaveProvider({
  children,
}: Readonly<{ children: ReactNode }>) {
  const { state } = useAccountSnapshot();
  const { command } = useSessionActions();
  const {
    appearanceOwnerId: owner,
    signedIn,
    offline,
    busy,
    pending,
    queuedCount,
  } = useSessionStatus();
  const [edits, setEdits] = useState<Edits | null>(null);
  const stored = useAvatarDraft(signedIn ? owner : null, "wardrobe");
  const { change: storeAvatar, status: draftStatus } = stored;
  const [immediateCode, setImmediateCode] = useState<string | null>(null);
  const [attempted, setAttempted] = useState<string | null>(null);
  const [submittedKeys, setSubmittedKeys] = useState<
    Partial<Record<Field, string>>
  >({});
  const [failure, setFailure] = useState<{ owner: string; key: string } | null>(
    null,
  );
  const [flight, setFlight] = useState<{ owner: string; key: string } | null>(
    null,
  );
  const lock = useRef(false);
  const currentOwner = useRef(owner);
  const alive = useRef(0);
  const epoch = useRef(0);
  useEffect(() => {
    currentOwner.current = owner;
  }, [owner]);
  useEffect(() => {
    const instance = ++epoch.current;
    alive.current = instance;
    return () => {
      if (alive.current === instance) alive.current = 0;
    };
  }, []);
  const writesOutstanding = !!flight || busy || pending || queuedCount > 0;
  const draft: Edits | null = owner
    ? {
        ...(edits?.owner === owner ? edits : {}),
        owner,
        avatarCode: stored.code ?? undefined,
      }
    : null;
  let clearAvatar = false;
  if (edits && edits.owner !== owner) setEdits(null);
  if (draft && state) {
    let clearedReward = false;
    for (const field of appearanceFields) {
      const value = draft[field];
      if (value === undefined || value !== (state.profile[field] ?? null))
        continue;
      // A matching choice can be undoing an earlier write that is still in flight.
      if (
        writesOutstanding &&
        submittedKeys[field] !== JSON.stringify([owner, field, value])
      )
        continue;
      delete draft[field];
      if (field === "avatarCode") clearAvatar = true;
      else clearedReward = true;
    }
    if (clearedReward)
      setEdits({
        owner: draft.owner,
        badgeId: draft.badgeId,
        frameId: draft.frameId,
      });
  }
  useEffect(() => {
    if (clearAvatar && draftStatus === "ready") storeAvatar(null);
  }, [clearAvatar, draftStatus, storeAvatar]);
  const avatarCode =
    draft?.avatarCode ?? state?.profile.avatarCode ?? starterAvatar;
  const badgeId =
    draft?.badgeId === undefined
      ? (state?.profile.badgeId ?? null)
      : draft.badgeId;
  const frameId =
    draft?.frameId === undefined
      ? (state?.profile.frameId ?? null)
      : draft.frameId;
  const change = nextAppearanceChange(draft, state?.profile);
  const field = change?.field;
  const value = change?.value ?? null;
  const key = field && owner ? JSON.stringify([owner, field, value]) : null;
  const wearable = canSaveAppearance(state, field, value);
  const delay = field === "avatarCode" && value === immediateCode ? 0 : 650;
  useEffect(() => {
    if (
      !state ||
      !owner ||
      !signedIn ||
      !field ||
      !key ||
      !wearable ||
      (field === "avatarCode" && draftStatus !== "ready") ||
      offline ||
      busy ||
      pending ||
      queuedCount > 0 ||
      flight ||
      attempted === key
    )
      return;
    const instance = alive.current;
    const timer = setTimeout(() => {
      if (currentOwner.current !== owner || !alive.current || lock.current)
        return;
      lock.current = true;
      setFlight({ owner, key });
      setAttempted(key);
      setSubmittedKeys((previous) => ({ ...previous, [field]: key }));
      const rewardAction =
        field === "badgeId"
          ? questActions.selectBadge
          : questActions.selectFrame;
      const input =
        field === "avatarCode"
          ? { action: questActions.saveAvatar, avatarCode: value! }
          : { action: rewardAction, rewardId: value };
      void command(input, owner)
        .catch(() => {
          if (alive.current === instance && currentOwner.current === owner)
            setFailure({ owner, key });
        })
        .finally(() => {
          lock.current = false;
          if (alive.current === instance) setFlight(null);
        });
    }, delay);
    return () => clearTimeout(timer);
  }, [
    state,
    owner,
    signedIn,
    field,
    key,
    value,
    wearable,
    draftStatus,
    offline,
    busy,
    pending,
    queuedCount,
    flight,
    attempted,
    command,
    delay,
  ]);
  const edit = useCallback(
    (change: Partial<Omit<Edits, "owner">>) => {
      if (!owner || currentOwner.current !== owner) return;
      setEdits((previous) => ({
        ...(previous?.owner === owner ? previous : {}),
        owner,
        ...change,
      }));
      setAttempted(null);
      setFailure(null);
    },
    [owner],
  );
  const changeAvatar = useCallback(
    (code: string, immediate = false) => {
      if (!owner || currentOwner.current !== owner) return;
      setImmediateCode(immediate ? code : null);
      storeAvatar(code);
      setAttempted(null);
      setFailure(null);
    },
    [owner, storeAvatar],
  );
  const changeReward = useCallback(
    (kind: "Badge" | "Frame", id: string | null) => {
      if (id === (kind === "Badge" ? badgeId : frameId)) return;
      edit(kind === "Badge" ? { badgeId: id } : { frameId: id });
    },
    [edit, badgeId, frameId],
  );
  const retry = useCallback(() => {
    setAttempted(null);
    setFailure(null);
  }, []);
  const serverFailed =
    !!key &&
    !!owner &&
    !flight &&
    !busy &&
    !pending &&
    queuedCount === 0 &&
    ((failure?.owner === owner && failure.key === key) || attempted === key);
  const failed = !!stored.error || serverFailed;
  const notice =
    stored.error ||
    (field === "avatarCode" && offline && wearable
      ? draftStatus === "ready"
        ? Platform.OS === "web"
          ? "Keep this page open. Reconnect to sync your traveler."
          : "Traveler changes saved on this device. Reconnect to sync."
        : "Saving your traveler on this device…"
      : appearanceNotice(key, wearable, offline, serverFailed));
  const draftReady = !!draftStatus && draftStatus !== "read-error";
  const retrySave = stored.error ? stored.retry : retry;
  const context = useMemo(
    () => ({
      previewAvatar: draft?.avatarCode,
      avatarCode,
      badgeId,
      frameId,
      notice,
      failed,
      draftReady,
      changeAvatar,
      changeReward,
      retry: retrySave,
    }),
    [
      draft?.avatarCode,
      avatarCode,
      badgeId,
      frameId,
      notice,
      failed,
      draftReady,
      changeAvatar,
      changeReward,
      retrySave,
    ],
  );
  return (
    <AppearanceContext.Provider value={context}>
      {children}
    </AppearanceContext.Provider>
  );
}

export function useAppearanceAutosave() {
  const value = useContext(AppearanceContext);
  if (!value)
    throw new Error("Appearance editing requires AppearanceAutosaveProvider.");
  return value;
}

/** A portrait can show the same local cosmetic choice while the quiet write settles. */
export function usePreviewAvatar(saved: string | null | undefined) {
  return useContext(AppearanceContext)?.previewAvatar ?? saved;
}

/** Only exceptional states get visible feedback; normal writes have no loading UI. */
export function AppearanceSaveNotice() {
  const appearance = useAppearanceAutosave();
  const { colors, styles } = useAppTheme();
  if (!appearance.notice) return null;
  return (
    <View
      style={{
        position: "absolute",
        left: 16,
        right: 16,
        bottom: 88,
        backgroundColor: colors.card,
        padding: 14,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.line,
        gap: 8,
      }}
    >
      <Text accessibilityRole="alert" style={styles.text}>
        {appearance.notice}
      </Text>
      {appearance.failed && (
        <Button
          title="Retry appearance save"
          secondary
          onPress={appearance.retry}
        />
      )}
    </View>
  );
}
