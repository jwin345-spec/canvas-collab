import { IndexeddbPersistence } from 'y-indexeddb';
import type * as Y from 'yjs';

/**
 * Keeps a copy of a room's document in the browser's IndexedDB, so edits made while
 * offline survive closing the tab. On the next visit the stored updates are applied to
 * the fresh Y.Doc and the CRDT merges them with whatever the server sends, so the order in
 * which local storage and the network arrive does not matter.
 */
export interface LocalPersistence {
  /** False when IndexedDB is unavailable (some private-browsing modes, locked-down profiles). */
  readonly enabled: boolean;
  /**
   * Resolves once stored updates have been applied to the document (immediately when
   * disabled). Nothing waits on it before showing the board: the network sync is independent.
   */
  readonly whenSynced: Promise<void>;
  /** Stops writing; the stored copy stays for the next visit. */
  destroy(): Promise<void>;
  /** Deletes the stored copy of this room. */
  clear(): Promise<void>;
}

export function localDbName(roomId: string): string {
  return `canvas-collab:room:${roomId}`;
}

export function persistLocally(
  doc: Y.Doc,
  roomId: string,
  idb: IDBFactory | null = globalThis.indexedDB ?? null,
): LocalPersistence {
  if (!idb) {
    return {
      enabled: false,
      whenSynced: Promise.resolve(),
      destroy: () => Promise.resolve(),
      clear: () => Promise.resolve(),
    };
  }

  const persistence = new IndexeddbPersistence(localDbName(roomId), doc);

  return {
    enabled: true,
    whenSynced: persistence.whenSynced.then(() => undefined),
    // Closing fails only if the database never opened; the board does not depend on it,
    // so there is nothing to recover.
    destroy: () => persistence.destroy().catch(() => undefined),
    clear: () => persistence.clearData(),
  };
}
