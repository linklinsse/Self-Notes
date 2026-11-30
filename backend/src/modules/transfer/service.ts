import type { PrismaClient } from '@prisma/client';
import { categoryNameKey, contentKey, titleKey } from '../../lib/fold.js';
import { MAX_CONTENT_BYTES } from '../notes/service.js';
import { type ExportNote, buildExportZip, parseNoteFile } from './format.js';

/** Color of the categories an import creates when the file gives none. */
export const DEFAULT_CATEGORY_COLOR = '#90A4AE';

/**
 * NOTE-25: the user's own notes, archived ones included, without the trash; their categories and
 * their colors. Notes shared with them belong to someone else and stay out.
 */
export async function exportNotes(prisma: PrismaClient, userId: string): Promise<Uint8Array> {
  const [members, categories] = await Promise.all([
    prisma.noteMember.findMany({
      where: { userId, role: 'owner', note: { trashedAt: null } },
      orderBy: { note: { createdAt: 'asc' } },
      include: {
        note: {
          include: {
            categories: {
              where: { category: { userId } },
              include: { category: { select: { name: true, position: true } } },
            },
          },
        },
      },
    }),
    prisma.category.findMany({ where: { userId }, orderBy: [{ position: 'asc' }, { name: 'asc' }] }),
  ]);
  const notes: ExportNote[] = members.map(({ note, pinned, archived }) => ({
    title: note.title,
    type: note.type,
    content: note.content,
    locked: note.locked,
    pinned,
    archived,
    categories: note.categories
      .map((c) => c.category)
      .sort((a, b) => a.position - b.position)
      .map((c) => c.name),
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
  }));
  return buildExportZip(
    notes,
    categories.map((c) => ({ name: c.name, color: c.color })),
  );
}

export interface ImportInput {
  files: { name: string; content: string }[];
  categories: { name: string; color: string }[];
}

/**
 * NOTE-25: each file becomes a new note owned by the user (nothing is overwritten). Categories are
 * matched by name, case ignored, and created when missing, with the color `categories` gives.
 */
export async function importNotes(prisma: PrismaClient, userId: string, input: ImportInput) {
  const colors = new Map(input.categories.map((c) => [categoryNameKey(c.name), c.color]));
  const existing = await prisma.category.findMany({ where: { userId }, select: { id: true, nameKey: true, position: true } });
  const categoryIds = new Map(existing.map((c) => [c.nameKey, c.id]));
  let position = Math.max(-1, ...existing.map((c) => c.position));

  const skipped: { name: string; reason: string }[] = [];
  let created = 0;
  for (const file of input.files) {
    let note;
    try {
      note = parseNoteFile(file.name, file.content);
      if (Buffer.byteLength(note.content, 'utf8') > MAX_CONTENT_BYTES) throw new Error('larger than 1 MB');
    } catch (err) {
      skipped.push({ name: file.name, reason: (err as Error).message });
      continue;
    }
    const ids: string[] = [];
    for (const name of note.categories) {
      const key = categoryNameKey(name);
      let id = categoryIds.get(key);
      if (!id) {
        const category = await prisma.category.create({
          data: { userId, name, nameKey: key, color: colors.get(key) ?? DEFAULT_CATEGORY_COLOR, position: ++position },
        });
        id = category.id;
        categoryIds.set(key, id);
      }
      ids.push(id);
    }
    const createdAt = note.createdAt ?? new Date();
    await prisma.note.create({
      data: {
        title: note.title,
        titleKey: titleKey(note.title),
        type: note.type,
        content: note.content,
        contentKey: contentKey(note.content, note.locked),
        locked: note.locked,
        updatedById: userId,
        createdAt,
        updatedAt: note.updatedAt ?? createdAt,
        members: { create: { userId, role: 'owner', pinned: note.pinned, archived: note.archived } },
        categories: { create: ids.map((categoryId) => ({ categoryId })) },
      },
    });
    created++;
  }
  return { created, skipped };
}
