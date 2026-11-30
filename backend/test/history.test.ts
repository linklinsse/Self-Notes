import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { MAX_REVISIONS, REVISION_GAP_MS } from '../src/modules/notes/revisions.js';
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

const history = async (user: TestUser, noteId: string) =>
  (await call(user, 'GET', `/notes/${noteId}/revisions`)).json() as {
    id: string;
    version: number;
    title: string;
    preview: string;
    editedBy: { username: string } | null;
  }[];

/** Pretend the last revision of the note was saved long ago. */
const age = (noteId: string) =>
  prisma.noteRevision.updateMany({ where: { noteId }, data: { createdAt: new Date(Date.now() - REVISION_GAP_MS - 1000) } });

describe('NOTE-24: history', () => {
  it('keeps the state an edit replaced, at most once per 10 minutes for the same person', async () => {
    const note = await createNote(app, alice, { title: 'Courses', content: 'Lait' });
    await call(alice, 'PATCH', `/notes/${note.id}`, { version: 1, content: 'Lait, pain' });
    await call(alice, 'PATCH', `/notes/${note.id}`, { version: 2, content: 'Lait, pain, oeufs' });
    let revisions = await history(alice, note.id);
    expect(revisions.map((r) => [r.version, r.preview])).toEqual([[1, 'Lait']]);
    expect(revisions[0]!.editedBy?.username).toBe('alice');

    await age(note.id);
    await call(alice, 'PATCH', `/notes/${note.id}`, { version: 3, content: 'Tout' });
    revisions = await history(alice, note.id);
    expect(revisions.map((r) => r.preview)).toEqual(['Lait, pain, oeufs', 'Lait']);
  });

  it("keeps someone else's state right away, and edits through links and checkboxes count", async () => {
    const note = await createNote(app, alice, { type: 'list', content: '- [ ] Lait' });
    await share(app, alice, note.id, bob, 'editor');
    await call(alice, 'PATCH', `/notes/${note.id}`, { version: 1, content: '- [ ] Lait\n- [ ] Pain' });
    await call(bob, 'POST', `/notes/${note.id}/items/toggle`, { index: 0, text: 'Lait', checked: true });
    const link = (await call(alice, 'POST', `/notes/${note.id}/links`, { role: 'editor' })).json();
    await call(null, 'PATCH', `/shared/${link.token}`, { version: 3, title: 'Par lien' });

    const revisions = await history(bob, note.id);
    expect(revisions.map((r) => [r.version, r.editedBy?.username ?? null])).toEqual([
      [3, 'bob'],
      [2, 'alice'],
      [1, 'alice'],
    ]);
  });

  it('a new empty note has no history yet', async () => {
    const note = await createNote(app, alice, { title: '', content: '' });
    await call(alice, 'PATCH', `/notes/${note.id}`, { version: 1, content: 'Bonjour' });
    expect(await history(alice, note.id)).toEqual([]);
  });

  it('reads one revision with its content, and restores it as a new version', async () => {
    const note = await createNote(app, alice, { title: 'Avant', content: 'Ancien texte' });
    await call(alice, 'PATCH', `/notes/${note.id}`, { version: 1, title: 'Après', content: 'Nouveau texte' });
    const [old] = await history(alice, note.id);

    const read = await call(alice, 'GET', `/notes/${note.id}/revisions/${old!.id}`);
    expect(read.json()).toMatchObject({ title: 'Avant', content: 'Ancien texte', type: 'text' });

    const restored = await call(alice, 'POST', `/notes/${note.id}/revisions/${old!.id}/restore`, { version: 2 });
    expect(restored.statusCode).toBe(200);
    expect(restored.json()).toMatchObject({ title: 'Avant', content: 'Ancien texte', version: 3 });
    // The state it replaced is kept, even within 10 minutes.
    expect((await history(alice, note.id)).map((r) => r.title)).toEqual(['Après', 'Avant']);

    const outdated = await call(alice, 'POST', `/notes/${note.id}/revisions/${old!.id}/restore`, { version: 2 });
    expect(outdated.statusCode).toBe(409);
    expect(outdated.json().error.code).toBe('NOTE_VERSION_CONFLICT');
  });

  it('viewers read the history but cannot restore; strangers see nothing', async () => {
    const note = await createNote(app, alice, { content: 'v1' });
    await call(alice, 'PATCH', `/notes/${note.id}`, { version: 1, content: 'v2' });
    await share(app, alice, note.id, bob, 'viewer');
    const [old] = await history(bob, note.id);
    expect(old!.preview).toBe('v1');
    expect((await call(bob, 'POST', `/notes/${note.id}/revisions/${old!.id}/restore`, { version: 2 })).statusCode).toBe(403);

    const carol = await registerUser(app, 'carol');
    expect((await call(carol, 'GET', `/notes/${note.id}/revisions`)).statusCode).toBe(404);
    expect((await call(carol, 'GET', `/notes/${note.id}/revisions/${old!.id}`)).statusCode).toBe(404);
    const other = await createNote(app, alice);
    expect((await call(alice, 'GET', `/notes/${other.id}/revisions/${old!.id}`)).statusCode).toBe(404);
  });

  it('keeps the newest 50 revisions', async () => {
    const note = await createNote(app, alice, { content: 'v1' });
    for (let v = 1; v <= MAX_REVISIONS + 3; v++) {
      await age(note.id);
      await call(alice, 'PATCH', `/notes/${note.id}`, { version: v, content: `v${v + 1}` });
    }
    const revisions = await history(alice, note.id);
    expect(revisions).toHaveLength(MAX_REVISIONS);
    expect(revisions[0]!.preview).toBe(`v${MAX_REVISIONS + 3}`);
  });

  it('NOTE-17: locking a note deletes its history, and a locked note keeps none', async () => {
    const note = await createNote(app, alice, { content: 'secret v1' });
    await call(alice, 'PATCH', `/notes/${note.id}`, { version: 1, content: 'secret v2' });
    expect(await history(alice, note.id)).toHaveLength(1);

    // A well-formed envelope, as in locked.test.ts.
    const envelope = (seed: number) =>
      JSON.stringify({
        v: 1,
        kdf: 'PBKDF2-SHA256',
        iter: 600_000,
        salt: Buffer.alloc(16, seed).toString('base64'),
        iv: Buffer.alloc(12, seed).toString('base64'),
        data: Buffer.alloc(48, seed).toString('base64'),
      });
    const locked = await call(alice, 'PATCH', `/notes/${note.id}`, { version: 2, locked: true, content: envelope(0) });
    expect(locked.statusCode, locked.body).toBe(200);
    expect(await history(alice, note.id)).toEqual([]);
    await age(note.id);
    await call(alice, 'PATCH', `/notes/${note.id}`, { version: 3, content: envelope(4) });
    expect(await history(alice, note.id)).toEqual([]);
    expect(await prisma.noteRevision.count()).toBe(0);
  });

  it('a note in the trash has no reachable history (NOTE-22)', async () => {
    const note = await createNote(app, alice, { content: 'v1' });
    await call(alice, 'PATCH', `/notes/${note.id}`, { version: 1, content: 'v2' });
    await call(alice, 'DELETE', `/notes/${note.id}`);
    expect((await call(alice, 'GET', `/notes/${note.id}/revisions`)).statusCode).toBe(404);
  });
});
