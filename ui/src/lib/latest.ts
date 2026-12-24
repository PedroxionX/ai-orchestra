import { useCallback, useEffect, useRef, useState } from "react";
import { messageOf } from "./core";

/** Agents write while the app is open: it reads again when `version` changes and when the user comes back. */
export function useLatest<T>(read: () => Promise<T>, version: unknown, onNotice: (text: string) => void) {
  const [value, setValue] = useState<T | null>(null);
  const turn = useRef(0);
  const last = useRef<Promise<void>>(undefined);
  const reload = useCallback(async () => {
    const mine = ++turn.current;
    const reading = (async () => {
      try {
        const next = await read();
        // If somebody else asked meanwhile, whoever waits for this one wants the last answer.
        if (mine === turn.current) setValue(next);
        else await last.current;
      } catch (e) {
        onNotice(messageOf(e));
      }
    })();
    last.current = reading;
    return reading;
  }, [read, onNotice]);
  useEffect(() => void reload(), [version, reload]);
  useEffect(() => {
    const again = () => void reload();
    addEventListener("focus", again);
    return () => removeEventListener("focus", again);
  }, [reload]);
  return { value, setValue, reload };
}
