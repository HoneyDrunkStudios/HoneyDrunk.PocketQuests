import { useCallback, useEffect, useRef, useState } from "react";
import { useSessionActions } from "../../session/session";
import type { AvatarDraftKind } from "../../session/storage";

type Draft = {
  owner: string;
  code: string | null;
  status: "ready" | "writing" | "read-error" | "write-error";
};

export function useAvatarDraft(
  owner: string | null | undefined,
  kind: AvatarDraftKind,
) {
  const { loadAvatarDraft, saveAvatarDraft } = useSessionActions();
  const [record, setRecord] = useState<Draft | null>(null);
  const [readAttempt, setReadAttempt] = useState(0);
  const revision = useRef(0);
  const draft = owner && record?.owner === owner ? record : null;
  if (record && record.owner !== owner) setRecord(null);

  useEffect(() => {
    const version = ++revision.current;
    let active = true;
    if (owner) {
      void loadAvatarDraft(owner, kind).then(
        (code) => {
          if (active && revision.current === version)
            setRecord({ owner, code, status: "ready" });
        },
        () => {
          if (active && revision.current === version)
            setRecord({ owner, code: null, status: "read-error" });
        },
      );
    }
    return () => {
      active = false;
    };
  }, [owner, kind, loadAvatarDraft, readAttempt]);

  const change = useCallback(
    (code: string | null) => {
      if (!owner) return;
      const version = ++revision.current;
      setRecord({ owner, code, status: "writing" });
      void saveAvatarDraft(owner, kind, code).then(
        () => {
          if (revision.current === version)
            setRecord({ owner, code, status: "ready" });
        },
        () => {
          if (revision.current === version)
            setRecord({ owner, code, status: "write-error" });
        },
      );
    },
    [owner, kind, saveAvatarDraft],
  );

  const error =
    draft?.status === "read-error"
      ? "Your saved traveler draft could not be opened. Please retry."
      : draft?.status === "write-error"
        ? "Your traveler draft could not be saved on this device. Please retry before closing."
        : "";
  function retry() {
    if (draft?.status === "write-error") change(draft.code);
    else if (draft?.status === "read-error")
      setReadAttempt((attempt) => attempt + 1);
  }
  return {
    code: draft?.code ?? null,
    status: draft?.status,
    change,
    error,
    retry,
  };
}
