import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { type TestUser, createCategory, createNote, createTestApp, prisma, registerUser, resetDb, share } from './helpers.js';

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

const duplicate = (user: TestUser, id: string) =>
  app.inject({ method: 'POST', url: `/api/v1/notes/${id}/duplicate`, headers: user.auth });

describe('NOTE-26: duplicate', () => {
  it('copies title, type, content and the caller\'s categories into a new note of the caller', async () => {
    const home = await createCategory(app, alice, 'Maison');
    const note = await createNote(app, alice, { title: 'Valise', type: 'list', content: '- [ ] Brosse', categoryIds: [home.id], pinned: true });
    const res = await duplicate(alice, note.id);
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      title: 'Valise (copy)',
      type: 'list',
      content: '- [ ] Brosse',
      role: 'owner',
      pinned: false,
      version: 1,
      categories: [{ id: home.id }],
    });
    expect(res.json().id).not.toBe(note.id);
    expect(await prisma.note.count()).toBe(2);
  });

  it('anyone who can read the note gets their own copy, without the sharing', async () => {
    const note = await createNote(app, alice, { title: '', content: 'Recette' });
    await share(app, alice, note.id, bob, 'viewer');
    const copy = (await duplicate(bob, note.id)).json();
    expect(copy).toMatchObject({ title: '', content: 'Recette', role: 'owner', shared: false, owner: { username: 'bob' } });
    const carol = await registerUser(app, 'carol');
    expect((await duplicate(carol, note.id)).statusCode).toBe(404);
  });

  it('a note in the trash cannot be copied', async () => {
    const note = await createNote(app, alice);
    await app.inject({ method: 'DELETE', url: `/api/v1/notes/${note.id}`, headers: alice.auth });
    expect((await duplicate(alice, note.id)).statusCode).toBe(404);
  });
});
