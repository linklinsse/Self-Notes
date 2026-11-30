import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authOf } from '../../plugins/auth.js';
import { exportNotes, importNotes } from './service.js';

const ColorSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Color must be #RRGGBB');

/** NOTE-25: export the user's notes as a zip of Markdown files, and import such files. */
export const transferRoutes: FastifyPluginAsyncZod = async (app) => {
  const { prisma } = app;
  app.addHook('onRequest', app.authenticate);
  const tags = ['transfer'];

  app.get(
    '/export',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        tags,
        summary:
          'Download your own notes (archived included, trash excluded) as a zip: notes/<title>.md with a front matter, and categories.json. The response is application/zip.',
      },
    },
    async (request, reply) => {
      const zip = await exportNotes(prisma, authOf(request).userId);
      const day = new Date().toISOString().slice(0, 10);
      return reply
        .header('Content-Type', 'application/zip')
        .header('Content-Disposition', `attachment; filename="self-notes-${day}.zip"`)
        .header('Cache-Control', 'no-store')
        .send(Buffer.from(zip));
    },
  );

  app.post(
    '/import',
    {
      bodyLimit: 25 * 1024 * 1024,
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
      schema: {
        tags,
        summary:
          'Create notes from Markdown or text files (an export, or other apps). The app sends the files of a zip in batches.',
        body: z.object({
          files: z
            .array(z.object({ name: z.string().min(1).max(500), content: z.string() }))
            .min(1)
            .max(100),
          categories: z
            .array(z.object({ name: z.string().trim().min(1).max(40), color: ColorSchema }))
            .max(1000)
            .default([]),
        }),
        response: {
          200: z.object({
            created: z.number().int(),
            skipped: z.array(z.object({ name: z.string(), reason: z.string() })),
          }),
        },
      },
    },
    async (request) => importNotes(prisma, authOf(request).userId, request.body),
  );
};
