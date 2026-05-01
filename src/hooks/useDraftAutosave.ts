import { useEffect, useRef } from "react";

/**
 * Calls the saver function on a debounce whenever `value` changes.
 * Also flushes on unmount.
 */
export function useDraftAutosave<T>(
  value: T,
  saver: (v: T) => Promise<void> | void,
  delayMs = 4000,
) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(value);
  latest.current = value;

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      Promise.resolve(saver(latest.current)).catch(() => {/* swallow; UI surfaces errors elsewhere */});
    }, delayMs);
    return () => { if (timer.current) clearTimeout(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // flush on unmount
  useEffect(() => () => {
    Promise.resolve(saver(latest.current)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
