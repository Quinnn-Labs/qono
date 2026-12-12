import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import type { EndUser } from 'interlude-sdk';

import { interlude } from './interlude';

type Session = { user: EndUser | null; loading: boolean };

const SessionContext = createContext<Session>({ user: null, loading: true });

/** Tracks who is signed in. The SDK restores a stored session on launch. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ user: null, loading: true });

  useEffect(() => {
    let live = true;
    const stop = interlude.auth.onChange((user) => live && setSession({ user, loading: false }));
    interlude.auth.ready.then(() => live && setSession({ user: interlude.auth.user, loading: false }));
    return () => {
      live = false;
      stop();
    };
  }, []);

  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  return useContext(SessionContext);
}
