import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { CommunityApiError, clearPendingWrite, markWriteUncertain, readPendingWrite, writeRequestId } from "./api";

type Pending<T> = { requestId: string; fingerprint: string; payload: T; uncertain: boolean };
export function usePendingComposer<T>(key: string, initial: T) {
  const [draft, setDraft] = useState(initial), [pending, setPending] = useState<Pending<T> | null>(null), [loadedKey, setLoadedKey] = useState("");
  useEffect(() => {
    setDraft(initial); setPending(null);
    try {
      const saved = sessionStorage.getItem(`${key}:draft`); if (saved) setDraft(JSON.parse(saved) as T);
      setPending(readPendingWrite<T>(`${key}:pending`));
    } catch { /* A missing/unreadable local draft must not block the form. */ }
    setLoadedKey(key);
  }, [key]);
  const ready = loadedKey === key;
  useEffect(() => { if (!ready) return; try { sessionStorage.setItem(`${key}:draft`, JSON.stringify(draft)); } catch { /* The live form remains usable when storage is unavailable. */ } }, [draft, key, ready]);
  function prepare(payload: T) {
    const next = writeRequestId(`${key}:pending`, payload, pending);
    setPending(next);
    return next;
  }
  function failed(intent: Pending<T>, error: unknown) {
    const status = error instanceof CommunityApiError ? error.status : 0;
    if (status === 0 || status >= 500) setPending(markWriteUncertain(`${key}:pending`, intent));
    else { clearPendingWrite(`${key}:pending`); setPending(null); }
  }
  function complete(reset: T = initial) {
    clearPendingWrite(`${key}:pending`); setPending(null); setDraft(reset);
  }
  function discard(reset: T = initial) {
    clearPendingWrite(`${key}:pending`);
    try { sessionStorage.removeItem(`${key}:draft`); } catch { /* Storage may be unavailable. */ }
    setPending(null); setDraft(reset);
  }
  return { draft: ready ? draft : initial, setDraft: setDraft as Dispatch<SetStateAction<T>>, pending: ready ? pending : null, ready, locked: !!pending?.uncertain, prepare, failed, complete, discard };
}
