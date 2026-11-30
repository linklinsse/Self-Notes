/**
 * NOTE-24: note history. Before a change, the note's state is kept as a revision when it is worth
 * keeping: someone else made it, or the last revision is older than REVISION_GAP_MS (so a long
 * editing session leaves a point every 10 minutes, not one per autosave). The newest
 * MAX_REVISIONS are kept per note. Locked notes (NOTE-17) keep none: their content is encrypted
 * and locking deletes the revisions, which hold readable content.
 */
import type { NoteType } from '@prisma/client';
import type { Db } from '../../db.js';
import { plainPreview } from '../../lib/tasklist.js';

export const REVISION_GAP_MS = 10 * 60 * 1000;
export const MAX_REVISIONS = 50;

/** A note as it is before a change. */
export interface PriorState {
  id: string;
  version: number;
  title: string;
  type: NoteType;
  content: string;
  locked: boolean;
  updatedById: string | null;
  updatedAt: Date;
}

/** Columns to read for `PriorState`. */
export const PRIOR_SELECT = {
  id: true,
  version: true,
  title: true,
  type: true,
  content: true,
  locked: true,
  updatedById: true,
  updatedAt: true,
} as const;

/**
 * Keep `prior` as a revision if it is worth keeping (see above). `force` keeps it anyway: before
 * a restore, the state being replaced must stay reachable.
 */
export async function recordRevision(
  db: Db,
  prior: PriorState,
  actorUserId: string | null,
  { force = false, now = new Date() }: { force?: boolean; now?: Date } = {},
): Promise<void> {
  if (prior.locked) return;
  // A note never written to (new and empty) has nothing to go back to.
  if (prior.version === 1 && prior.title === '' && prior.content === '') return;
  if (!force && prior.updatedById === actorUserId) {
    const last = await db.noteRevision.findFirst({
      where: { noteId: prior.id },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    if (last && now.getTime() - last.createdAt.getTime() < REVISION_GAP_MS) return;
  }
  await db.noteRevision.create({
    data: {
      noteId: prior.id,
      version: prior.version,
      title: prior.title,
      type: prior.type,
      content: prior.content,
      editedById: prior.updatedById,
      editedAt: prior.updatedAt,
      createdAt: now,
    },
  });
  const old = await db.noteRevision.findMany({
    where: { noteId: prior.id },
    orderBy: { createdAt: 'desc' },
    skip: MAX_REVISIONS,
    select: { id: true },
  });
  if (old.length > 0) await db.noteRevision.deleteMany({ where: { id: { in: old.map((r) => r.id) } } });
}

/** NOTE-17 / NOTE-24: a note being locked loses its history, which is readable content. */
export async function forgetRevisions(db: Db, noteId: string): Promise<void> {
  await db.noteRevision.deleteMany({ where: { noteId } });
}

const revisionInclude = { editedBy: { select: { id: true, username: true } } } as const;

/** The history of a note, newest first, without content. */
export async function listRevisions(db: Db, noteId: string) {
  const rows = await db.noteRevision.findMany({
    where: { noteId },
    orderBy: { createdAt: 'desc' },
    include: revisionInclude,
  });
  return rows.map((r) => ({
    id: r.id,
    version: r.version,
    title: r.title,
    type: r.type,
    preview: plainPreview(r.content, r.type),
    editedAt: r.editedAt.toISOString(),
    editedBy: r.editedBy,
  }));
}

/** One revision of a note, with its content. Null if it does not belong to the note. */
export async function getRevision(db: Db, noteId: string, revisionId: string) {
  const r = await db.noteRevision.findFirst({ where: { id: revisionId, noteId }, include: revisionInclude });
  if (!r) return null;
  return {
    id: r.id,
    version: r.version,
    title: r.title,
    type: r.type,
    content: r.content,
    editedAt: r.editedAt.toISOString(),
    editedBy: r.editedBy,
  };
}
