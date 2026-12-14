import type { PresenceUser } from '@canvas-collab/shared';
import type { CollabProvider } from '@canvas-collab/shared/client';
import { useEffect, useState } from 'react';
import { persistLocally } from '../lib/localPersistence';
import {
  type BoardSession,
  connectBoardSession,
  createBoardSession,
  destroyBoardSession,
} from '../lib/session';

export interface CollabSession {
  session: BoardSession;
  provider: CollabProvider;
}

/**
 * Creates the Y.Doc, awareness, undo manager, local IndexedDB copy and network provider for
 * a room and tears them down when the room changes or the component unmounts. Created inside
 * an effect so StrictMode's mount/unmount/mount cycle never leaks a socket.
 */
export function useCollabSession(roomId: string, user: PresenceUser): CollabSession | null {
  const [state, setState] = useState<CollabSession | null>(null);

  useEffect(() => {
    const session = createBoardSession(user);
    // Start loading the stored copy before connecting. Both apply as CRDT updates, so it
    // is safe for the server's state and the local copy to arrive in either order.
    const local = persistLocally(session.doc, roomId);
    const provider = connectBoardSession(session, roomId);
    setState({ session, provider });

    // Reconnect promptly when the network returns instead of waiting out the backoff.
    const handleOnline = () => {
      provider.disconnect();
      provider.connect();
    };
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
      provider.destroy();
      // Stop writing before the doc is destroyed; the stored copy stays for the next visit.
      void local.destroy();
      destroyBoardSession(session);
      setState(null);
    };
  }, [roomId, user]);

  return state;
}
