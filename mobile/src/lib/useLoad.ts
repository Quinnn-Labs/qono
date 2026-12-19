import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { message } from './errors';
import { onReconnect } from './offline';

type Loaded<T> = {
  data: T | undefined;
  error: string | null;
  /** True on the first load, before there is anything to show. */
  loading: boolean;
  /** True while a pull-to-refresh runs. */
  refreshing: boolean;
  refresh: () => void;
};

/**
 * Loads data when the screen comes into focus, so returning from a study
 * session or a new deck shows fresh counts. Keeps the last good data on
 * screen while reloading. With once, it loads when deps change only: for
 * editors, which own their data while open.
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
        const value = await run();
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
    [run],
  );

  const once = !!opts.once;
  useFocusEffect(
    useCallback(() => {
      if (!once) fetchNow(false);
    }, [fetchNow, once]),
  );
  useEffect(() => {
    if (once) fetchNow(false);
  }, [fetchNow, once]);
  // What was shown from the saved copy is refreshed once the network is back.
  // Editors (once) own their data while open, so they are left alone.
  useEffect(() => (once ? undefined : onReconnect(() => fetchNow(false))), [fetchNow, once]);

  return { data, error, loading: data === undefined && error === null, refreshing, refresh: () => fetchNow(true) };
}
