import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError, notFound } from '../../errors.js';
import { authOf } from '../../plugins/auth.js';
import { mayChangeLock, requireMemberRole } from './access.js';
import {
  CreateNoteSchema,
  DeleteQuerySchema,
  IdParamsSchema,
  ListQuerySchema,
  NoteListSchema,
  NoteSchema,
  RestoreRevisionSchema,
  RevisionParamsSchema,
  RevisionSchema,
  RevisionSummarySchema,
  ToggleItemSchema,
  UpdateNoteSchema,
} from './schemas.js';
import {
  applyNoteUpdate,
  applyToggleItem,
  createNote,
  duplicateNote,
  emptyTrash,
  getNote,
  listNotes,
  restoreNote,
  setNoteCategories,
  trashNote,
  versionConflict,
} from './service.js';
import { getRevision, listRevisions } from './revisions.js';

export const noteRoutes: FastifyPluginAsyncZod = async (app) => {
  const { prisma } = app;
  app.addHook('onRequest', app.authenticate);
  const tags = ['notes'];

  app.get(
    '/notes',
    {
      schema: {
        tags,
        summary: 'List notes (summaries): My notes, Shared with me, or All',
        querystring: ListQuerySchema,
        response: { 200: NoteListSchema },
      },
    },
    async (request) => listNotes(prisma, authOf(request).userId, request.query),
  );

  app.post(
    '/notes',
    { schema: { tags, summary: 'Create a note', body: CreateNoteSchema, response: { 201: NoteSchema } } },
    async (request, reply) => reply.status(201).send(await createNote(prisma, authOf(request).userId, request.body)),
  );

  app.get(
    '/notes/:id',
    {
      schema: {
        tags,
        summary: 'Get a note. With trashed=true, a note of the caller\'s trash (NOTE-22).',
        params: IdParamsSchema,
        querystring: z.object({ trashed: z.enum(['true', 'false']).default('false') }),
        response: { 200: NoteSchema },
      },
    },
    async (request) =>
      getNote(prisma, request.params.id, authOf(request).userId, request.query.trashed === 'true' ? 'only' : 'live'),
  );

  app.patch(
    '/notes/:id',
    {
      schema: {
        tags,
        summary: 'Update title / type / content (editor). 409 NOTE_VERSION_CONFLICT if outdated.',
        params: IdParamsSchema,
        body: UpdateNoteSchema,
        response: { 200: NoteSchema },
      },
    },
    async (request) => {
      const { userId } = authOf(request);
      const noteId = request.params.id;
      const role = await requireMemberRole(prisma, noteId, userId, 'editor');
      if (!(await applyNoteUpdate(prisma, noteId, userId, request.body, { mayChangeLock: mayChangeLock(role) }))) {
        throw versionConflict(await getNote(prisma, noteId, userId));
      }
      return getNote(prisma, noteId, userId);
    },
  );

  app.post(
    '/notes/:id/items/toggle',
    {
      schema: {
        tags,
        summary: 'Check or uncheck one list item (editor). Used by the app and the widgets.',
        params: IdParamsSchema,
        body: ToggleItemSchema,
        response: { 200: NoteSchema },
      },
    },
    async (request) => {
      const { userId } = authOf(request);
      await requireMemberRole(prisma, request.params.id, userId, 'editor');
      await applyToggleItem(prisma, request.params.id, userId, request.body);
      return getNote(prisma, request.params.id, userId);
    },
  );

  // A static path: the router prefers it to /notes/:id.
  app.delete(
    '/notes/trash',
    {
      schema: {
        tags,
        summary: "Empty the caller's trash: its notes are deleted for good (NOTE-22)",
        response: { 200: z.object({ deleted: z.number().int() }) },
      },
    },
    async (request) => ({ deleted: await emptyTrash(prisma, authOf(request).userId) }),
  );

  app.delete(
    '/notes/:id',
    {
      schema: {
        tags,
        summary:
          'Move a note to the trash, for everyone (owner, NOTE-22). With permanent=true, delete it for good at once, from the trash or not.',
        params: IdParamsSchema,
        querystring: DeleteQuerySchema,
      },
    },
    async (request, reply) => {
      const noteId = request.params.id;
      if (request.query.permanent) {
        await requireMemberRole(prisma, noteId, authOf(request).userId, 'owner', 'any');
        await prisma.note.delete({ where: { id: noteId } });
      } else {
        await requireMemberRole(prisma, noteId, authOf(request).userId, 'owner');
        await trashNote(prisma, noteId);
      }
      return reply.status(204).send();
    },
  );

  app.post(
    '/notes/:id/restore',
    {
      schema: {
        tags,
        summary: 'Take a note out of the trash (owner, NOTE-22)',
        params: IdParamsSchema,
        response: { 200: NoteSchema },
      },
    },
    async (request) => {
      const { userId } = authOf(request);
      await requireMemberRole(prisma, request.params.id, userId, 'owner', 'only');
      await restoreNote(prisma, request.params.id);
      return getNote(prisma, request.params.id, userId);
    },
  );

  app.post(
    '/notes/:id/duplicate',
    {
      schema: {
        tags,
        summary: 'Make a copy of a note you can read, owned by you (NOTE-26)',
        params: IdParamsSchema,
        response: { 201: NoteSchema },
      },
    },
    async (request, reply) =>
      reply.status(201).send(await duplicateNote(prisma, request.params.id, authOf(request).userId)),
  );

  app.get(
    '/notes/:id/revisions',
    {
      schema: {
        tags,
        summary: 'History: earlier states of the note, newest first (NOTE-24)',
        params: IdParamsSchema,
        response: { 200: z.array(RevisionSummarySchema) },
      },
    },
    async (request) => {
      await requireMemberRole(prisma, request.params.id, authOf(request).userId, 'viewer');
      return listRevisions(prisma, request.params.id);
    },
  );

  app.get(
    '/notes/:id/revisions/:revisionId',
    {
      schema: {
        tags,
        summary: 'One earlier state of the note, with its content (NOTE-24)',
        params: RevisionParamsSchema,
        response: { 200: RevisionSchema },
      },
    },
    async (request) => {
      await requireMemberRole(prisma, request.params.id, authOf(request).userId, 'viewer');
      const revision = await getRevision(prisma, request.params.id, request.params.revisionId);
      if (!revision) throw notFound('Revision not found.');
      return revision;
    },
  );

  app.post(
    '/notes/:id/revisions/:revisionId/restore',
    {
      schema: {
        tags,
        summary:
          'Bring back an earlier state (editor, NOTE-24). The current state is kept in the history. 409 NOTE_VERSION_CONFLICT if outdated.',
        params: RevisionParamsSchema,
        body: RestoreRevisionSchema,
        response: { 200: NoteSchema },
      },
    },
    async (request) => {
      const { userId } = authOf(request);
      const { id: noteId, revisionId } = request.params;
      await requireMemberRole(prisma, noteId, userId, 'editor');
      const revision = await getRevision(prisma, noteId, revisionId);
      if (!revision) throw notFound('Revision not found.');
      const note = await prisma.note.findUniqueOrThrow({ where: { id: noteId }, select: { locked: true } });
      if (note.locked) throw new AppError(409, 'NOTE_LOCKED', 'A locked note has no history.');
      const update = { version: request.body.version, title: revision.title, type: revision.type, content: revision.content };
      if (!(await applyNoteUpdate(prisma, noteId, userId, update, { mayChangeLock: false, forceRevision: true }))) {
        throw versionConflict(await getNote(prisma, noteId, userId));
      }
      return getNote(prisma, noteId, userId);
    },
  );

  app.put(
    '/notes/:id/archived',
    {
      schema: {
        tags,
        summary: 'Archive or unarchive, for the caller only (NOTE-23)',
        params: IdParamsSchema,
        body: z.object({ archived: z.boolean() }),
      },
    },
    async (request, reply) => {
      const { userId } = authOf(request);
      await requireMemberRole(prisma, request.params.id, userId, 'viewer');
      await prisma.noteMember.update({
        where: { noteId_userId: { noteId: request.params.id, userId } },
        data: { archived: request.body.archived },
      });
      return reply.status(204).send();
    },
  );

  app.put(
    '/notes/:id/pinned',
    {
      schema: {
        tags,
        summary: 'Pin or unpin, for the caller only (NOTE-11)',
        params: IdParamsSchema,
        body: z.object({ pinned: z.boolean() }),
      },
    },
    async (request, reply) => {
      const { userId } = authOf(request);
      await requireMemberRole(prisma, request.params.id, userId, 'viewer');
      await prisma.noteMember.update({
        where: { noteId_userId: { noteId: request.params.id, userId } },
        data: { pinned: request.body.pinned },
      });
      return reply.status(204).send();
    },
  );

  app.put(
    '/notes/:id/categories',
    {
      schema: {
        tags,
        summary: "Replace the caller's own categories on the note (CAT-4)",
        params: IdParamsSchema,
        body: z.object({ categoryIds: z.array(z.uuid()).max(100) }),
      },
    },
    async (request, reply) => {
      const { userId } = authOf(request);
      await requireMemberRole(prisma, request.params.id, userId, 'viewer');
      await prisma.$transaction((tx) => setNoteCategories(tx, request.params.id, userId, request.body.categoryIds));
      return reply.status(204).send();
    },
  );
};
