import 'fake-indexeddb/auto';
import { addShape, makeBoxShape, readShapes } from '@canvas-collab/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { localDbName, type LocalPersistence, persistLocally } from '../src/lib/localPersistence';
import { type BoardSession, createBoardSession, destroyBoardSession } from '../src/lib/session';

const user = { id: 'local-user', name: 'Calm Heron', color: '#ef4444' };
const open: { session: BoardSession; local: LocalPersistence }[] = [];
let roomCounter = 0;

/** Each test gets its own room so stored data never leaks between tests. */
function freshRoom(): string {
  roomCounter += 1;
  return `persist-test-${roomCounter}`;
}

async function openBoard(roomId: string) {
  const session = createBoardSession(user);
  const local = persistLocally(session.doc, roomId);
  open.push({ session, local });
  await local.whenSynced;
  return { session, local };
}

async function closeBoard(board: { session: BoardSession; local: LocalPersistence }) {
  await board.local.destroy();
  destroyBoardSession(board.session);
  open.splice(open.indexOf(board), 1);
}

afterEach(async () => {
  for (const board of [...open]) await closeBoard(board);
});

describe('persistLocally', () => {
  it('names the database after the room', () => {
    expect(localDbName('team-retro')).toBe('canvas-collab:room:team-retro');
  });

  it('restores shapes after the tab is closed and reopened', async () => {
    const roomId = freshRoom();
    const first = await openBoard(roomId);
    const shape = makeBoxShape('sticky', { x: 120, y: 80 }, { createdBy: user.id, zIndex: 1 });
    addShape(first.session.doc, shape, first.session.localOrigin);
    await closeBoard(first);

    const second = await openBoard(roomId);
    expect(readShapes(second.session.doc).map((s) => s.id)).toEqual([shape.id]);
  });

  it('keeps rooms separate', async () => {
    const a = await openBoard(freshRoom());
    addShape(
      a.session.doc,
      makeBoxShape('rect', { x: 0, y: 0 }, { createdBy: user.id, zIndex: 1 }),
      a.session.localOrigin,
    );
    await closeBoard(a);

    const b = await openBoard(freshRoom());
    expect(readShapes(b.session.doc)).toEqual([]);
  });

  it('does not put restored shapes on the undo stack', async () => {
    const roomId = freshRoom();
    const first = await openBoard(roomId);
    addShape(
      first.session.doc,
      makeBoxShape('sticky', { x: 0, y: 0 }, { createdBy: user.id, zIndex: 1 }),
      first.session.localOrigin,
    );
    await closeBoard(first);

    const second = await openBoard(roomId);
    expect(readShapes(second.session.doc)).toHaveLength(1);
    expect(second.session.undoManager.canUndo()).toBe(false);
  });

  it('clear() deletes the stored copy', async () => {
    const roomId = freshRoom();
    const first = await openBoard(roomId);
    addShape(
      first.session.doc,
      makeBoxShape('sticky', { x: 0, y: 0 }, { createdBy: user.id, zIndex: 1 }),
      first.session.localOrigin,
    );
    await first.local.clear();
    open.splice(open.indexOf(first), 1);
    destroyBoardSession(first.session);

    const second = await openBoard(roomId);
    expect(readShapes(second.session.doc)).toEqual([]);
  });

  it('is a no-op when IndexedDB is unavailable', async () => {
    const session = createBoardSession(user);
    const local = persistLocally(session.doc, freshRoom(), null);
    expect(local.enabled).toBe(false);
    await expect(local.whenSynced).resolves.toBeUndefined();
    await expect(local.destroy()).resolves.toBeUndefined();
    await expect(local.clear()).resolves.toBeUndefined();
    destroyBoardSession(session);
  });
});
