import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { purgeTrash } from '../src/modules/notes/service.js';
import { type TestUser, createNote, createTestApp, prisma, registerUser, resetDb, share } from './helpers.js';

let app: App;
let alice: TestUser;
let bob: TestUser;

beforeAll(async () => {
  app = await createTestApp();
});
beforeEach(async () => {
  await resetDb();
  alice = await registerUser(app, 'alice');
  bob = await registerUser(app, 'bob');
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const call = (user: TestUser | null, method: string, url: string, payload?: Record<string, unknown>) =>
  app.inject({
    method: method as 'GET',
    url: `/api/v1${url}`,
    headers: user ? user.auth : {},
    ...(payload ? { payload } : {}),
  });

const titles = async (user: TestUser, query = '') =>
  ((await call(user, 'GET', `/notes${query}`)).json().items as { title: string }[]).map((n) => n.title);

describe('NOTE-22: trash', () => {
  it('deleting moves the note to the owner\'s trash, where it can be read and restored', async () => {
    const note = await createNote(app, alice, { title: 'Old' });
    await createNote(app, alice, { title: 'Kept' });
    expect((await call(alice, 'DELETE', `/notes/${note.id}`)).statusCode).toBe(204);

    expect(await titles(alice)).toEqual(['Kept']);
    const trash = (await call(alice, 'GET', '/notes?view=trash')).json().items;
    expect(trash.map((n: { title: string }) => n.title)).toEqual(['Old']);
    expect(trash[0].trashedAt).not.toBeNull();

    expect((await call(alice, 'GET', `/notes/${note.id}`)).statusCode).toBe(404);
    const read = await call(alice, 'GET', `/notes/${note.id}?trashed=true`);
    expect(read.statusCode).toBe(200);
    expect(read.json().content).toBe('Hello');
    // A note in the trash cannot be changed: restore it first.
    expect((await call(alice, 'PATCH', `/notes/${note.id}`, { version: 1, title: 'x' })).statusCode).toBe(404);

    const restored = await call(alice, 'POST', `/notes/${note.id}/restore`);
    expect(restored.statusCode).toBe(200);
    expect(restored.json()).toMatchObject({ title: 'Old', trashedAt: null });
    expect((await titles(alice)).sort()).toEqual(['Kept', 'Old']);
    expect((await call(alice, 'POST', `/notes/${note.id}/restore`)).statusCode).toBe(404);
  });

  it('members and share links lose the note while it is in the trash, and get it back on restore', async () => {
    const note = await createNote(app, alice, { title: 'Shared' });
    await share(app, alice, note.id, bob, 'editor');
    const link = (await call(alice, 'POST', `/notes/${note.id}/links`, { role: 'viewer' })).json();
    await call(alice, 'DELETE', `/notes/${note.id}`);

    expect(await titles(bob, '?scope=shared')).toEqual([]);
    expect((await call(bob, 'GET', `/notes/${note.id}`)).statusCode).toBe(404);
    expect((await call(bob, 'GET', `/notes/${note.id}?trashed=true`)).statusCode).toBe(404);
    expect((await call(bob, 'POST', `/notes/${note.id}/restore`)).statusCode).toBe(404);
    expect((await call(bob, 'DELETE', `/notes/${note.id}?permanent=true`)).statusCode).toBe(404);
    expect(await titles(bob, '?view=trash')).toEqual([]);
    expect((await call(null, 'GET', `/shared/${link.token}`)).statusCode).toBe(404);

    await call(alice, 'POST', `/notes/${note.id}/restore`);
    expect(await titles(bob, '?scope=shared')).toEqual(['Shared']);
    expect((await call(null, 'GET', `/shared/${link.token}`)).statusCode).toBe(200);
  });

  it('only the owner moves a note to the trash', async () => {
    const note = await createNote(app, alice);
    await share(app, alice, note.id, bob, 'editor');
    expect((await call(bob, 'DELETE', `/notes/${note.id}`)).statusCode).toBe(403);
    expect((await call(bob, 'DELETE', `/notes/${note.id}?permanent=true`)).statusCode).toBe(403);
  });

  it('permanent=true deletes for good at once, from the trash or not', async () => {
    const live = await createNote(app, alice);
    const trashed = await createNote(app, alice);
    await call(alice, 'DELETE', `/notes/${trashed.id}`);
    expect((await call(alice, 'DELETE', `/notes/${live.id}?permanent=true`)).statusCode).toBe(204);
    expect((await call(alice, 'DELETE', `/notes/${trashed.id}?permanent=true`)).statusCode).toBe(204);
    expect(await prisma.note.count()).toBe(0);
  });

  it('emptying the trash deletes only the caller\'s notes in the trash', async () => {
    const mine = await createNote(app, alice, { title: 'Mine' });
    await createNote(app, alice, { title: 'Live' });
    const bobs = await createNote(app, bob, { title: 'Bob' });
    await call(alice, 'DELETE', `/notes/${mine.id}`);
    await call(bob, 'DELETE', `/notes/${bobs.id}`);

    const res = await call(alice, 'DELETE', '/notes/trash');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ deleted: 1 });
    expect(await titles(alice)).toEqual(['Live']);
    expect(await titles(bob, '?view=trash')).toEqual(['Bob']);
  });

  it('notes are purged after TRASH_RETENTION_DAYS', async () => {
    const old = await createNote(app, alice, { title: 'Old' });
    const recent = await createNote(app, alice, { title: 'Recent' });
    const live = await createNote(app, alice, { title: 'Live' });
    const day = 24 * 60 * 60 * 1000;
    await prisma.note.update({ where: { id: old.id }, data: { trashedAt: new Date(Date.now() - 8 * day) } });
    await prisma.note.update({ where: { id: recent.id }, data: { trashedAt: new Date(Date.now() - 6 * day) } });

    expect(await purgeTrash(prisma, 7)).toBe(1);
    const left = await prisma.note.findMany({ orderBy: { title: 'asc' }, select: { id: true } });
    expect(left.map((n) => n.id)).toEqual([live.id, recent.id]);
  });

  it('the server purges at startup and reports the retention in /api/health', async () => {
    const note = await createNote(app, alice);
    await prisma.note.update({ where: { id: note.id }, data: { trashedAt: new Date(Date.now() - 3 * 86_400_000) } });
    const other = await createTestApp({ TRASH_RETENTION_DAYS: '2' });
    try {
      expect(await prisma.note.count()).toBe(0);
      expect((await other.inject({ method: 'GET', url: '/api/health' })).json().trashRetentionDays).toBe(2);
    } finally {
      await other.close();
    }
  });
});

describe('NOTE-23: archive', () => {
  it('archives for the caller only; archived notes have their own view', async () => {
    const note = await createNote(app, alice, { title: 'Shared' });
    await createNote(app, alice, { title: 'Other' });
    await share(app, alice, note.id, bob, 'viewer');

    expect((await call(bob, 'PUT', `/notes/${note.id}/archived`, { archived: true })).statusCode).toBe(204);
    expect(await titles(bob, '?scope=all')).toEqual([]);
    expect(await titles(bob, '?scope=all&view=archive')).toEqual(['Shared']);
    expect((await call(bob, 'GET', `/notes/${note.id}`)).json().archived).toBe(true);
    // Alice still sees it in her grid.
    expect((await titles(alice)).sort()).toEqual(['Other', 'Shared']);
    expect(await titles(alice, '?view=archive')).toEqual([]);

    await call(bob, 'PUT', `/notes/${note.id}/archived`, { archived: false });
    expect(await titles(bob, '?scope=all')).toEqual(['Shared']);
  });

  it('an archived note moved to the trash shows in the trash, and comes back archived', async () => {
    const note = await createNote(app, alice, { title: 'A' });
    await call(alice, 'PUT', `/notes/${note.id}/archived`, { archived: true });
    await call(alice, 'DELETE', `/notes/${note.id}`);
    expect(await titles(alice, '?view=archive')).toEqual([]);
    expect(await titles(alice, '?view=trash')).toEqual(['A']);
    await call(alice, 'POST', `/notes/${note.id}/restore`);
    expect(await titles(alice, '?view=archive')).toEqual(['A']);
  });

  it('strangers cannot archive a note', async () => {
    const note = await createNote(app, alice);
    expect((await call(bob, 'PUT', `/notes/${note.id}/archived`, { archived: true })).statusCode).toBe(404);
  });
});
