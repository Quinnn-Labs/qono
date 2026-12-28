import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { message } from './errors';
import { onFresher, onReconnect, showingCopies } from './offline';

type Loaded<T> = {
  data: T | undefined;
  error: string | null;
  /** True on the first load, before there is anything to show. */
  loading: boolean;
  /** True while a pull-to-refresh runs. */
  refreshing: boolean;
  refresh: () => void;
};

/** A focus this soon after mounting is the mount's own, not a return to the screen. */
const MOUNT_FOCUS_MS = 500;

/**
 * Loads data when the screen comes into focus, so returning from a study
 * session or a new deck shows fresh counts. Keeps the last good data on
 * screen while reloading. Draws from the saved copy at once where there is
 * one, and loads again when the server's answer differs, so a screen seen
 * before opens without a spinner. With once, it loads when deps change
 * only, and waits for the server: for editors, which own their data while
 * open.
 */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[], opts: { once?: boolean } = {}): Loaded<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const seq = useRef(0);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(load, deps);

  const fetchNow = useCallback(
    async (pull: boolean) => {
      const n = ++seq.current;
      if (pull) setRefreshing(true);
      try {
        // A screen that only shows data draws from the saved copy at once
        // and catches up through onFresher; a pull, or an editor, waits for
        // the server.
        const value = await (pull || opts.once ? run() : showingCopies(run));
        if (n === seq.current) {
          setData(value);
          setError(null);
        }
      } catch (err) {
        if (n === seq.current) setError(message(err));
      } finally {
        if (n === seq.current) setRefreshing(false);
      }
    },
    [run, opts.once],
  );

  const once = !!opts.once;
  // Load on mount rather than wait for the focus event: a screen that opens
  // as the learner signs in can miss it, and would show its spinner forever.
  const mountedAt = useRef(0);
  useEffect(() => {
    mountedAt.current = Date.now();
    fetchNow(false);
  }, [fetchNow]);
  // Coming back to the screen loads again. The focus that comes with
  // mounting is skipped: the load above has it covered.
  useFocusEffect(
    useCallback(() => {
      if (!once && Date.now() - mountedAt.current > MOUNT_FOCUS_MS) fetchNow(false);
    }, [fetchNow, once]),
  );
  // What was shown from the saved copy is refreshed once the network is back.
  // Editors (once) own their data while open, so they are left alone.
  useEffect(() => (once ? undefined : onReconnect(() => fetchNow(false))), [fetchNow, once]);
  // A slow server's answer, after the saved copy was shown, is shown too.
  useEffect(() => (once ? undefined : onFresher(() => fetchNow(false))), [fetchNow, once]);

  return { data, error, loading: data === undefined && error === null, refreshing, refresh: () => fetchNow(true) };
}
