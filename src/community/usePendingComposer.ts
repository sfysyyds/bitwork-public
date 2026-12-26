import { useEffect, useRef, useState } from "react";
import { isUnconfirmedWrite, clearPendingWrite, markWriteUncertain, readPendingWrite, writeRequestId } from "./api";

type Pending<T> = { requestId: string; fingerprint: string; payload: T; uncertain: boolean };
export function usePendingComposer<T>(key: string, initial: T) {
  const [draft, setDraft] = useState(initial), [pending, setPending] = useState<Pending<T> | null>(null), [loadedKey, setLoadedKey] = useState("");
  const active = useRef(key);
  useEffect(() => {
    active.current = key;
    setDraft(initial); setPending(null);
    try {
      const saved = sessionStorage.getItem(`${key}:draft`); if (saved) setDraft(JSON.parse(saved) as T);
      const last = readPendingWrite<T>(`${key}:pending`);
      // Reloading mid-flight also leaves a request without a known result.
      if (last) { setPending({ ...last, uncertain: true }); setDraft(last.payload); }
    } catch { /* A missing/unreadable local draft must not block the form. */ }
    setLoadedKey(key);
  }, [key]);
  const ready = loadedKey === key;
  useEffect(() => { if (!ready) return; try { sessionStorage.setItem(`${key}:draft`, JSON.stringify(draft)); } catch { /* The live form remains usable when storage is unavailable. */ } }, [draft, key, ready]);
  function prepare(payload: T) {
    if (!ready || active.current !== key) throw new Error("正在切换账号或草稿，请稍后重试。");
    const next = writeRequestId(`${key}:pending`, payload, pending);
    setPending(next);
    return next;
  }
  function failed(intent: Pending<T>, error: unknown) {
    // A retry that fails before reconciliation cannot disprove the earlier write.
    if (intent.uncertain || isUnconfirmedWrite(error)) {
      const next = markWriteUncertain(`${key}:pending`, intent);
      if (active.current === key) { setPending(next); setDraft(intent.payload); }
    } else {
      clearPendingWrite(`${key}:pending`);
      if (active.current === key) setPending(null);
    }
  }
  function complete(reset: T = initial) {
    clearPendingWrite(`${key}:pending`);
    try { sessionStorage.removeItem(`${key}:draft`); } catch { /* optional */ }
    if (active.current === key) { setPending(null); setDraft(reset); }
  }
  return { draft: ready ? draft : initial, setDraft, pending: ready ? pending : null, ready, locked: ready && !!pending?.uncertain, prepare, failed, complete, discard: complete };
}
