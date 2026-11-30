import { strFromU8, unzipSync } from 'fflate';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { fileStem, noteToMarkdown, parseNoteFile } from '../src/modules/transfer/format.js';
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

const call = (user: TestUser, method: string, url: string, payload?: Record<string, unknown>) =>
  app.inject({ method: method as 'GET', url: `/api/v1${url}`, headers: user.auth, ...(payload ? { payload } : {}) });

async function exportOf(user: TestUser) {
  const res = await call(user, 'GET', '/export');
  expect(res.statusCode, res.body).toBe(200);
  expect(res.headers['content-type']).toBe('application/zip');
  expect(res.headers['content-disposition']).toMatch(/attachment; filename="self-notes-\d{4}-\d{2}-\d{2}\.zip"/);
  const files = unzipSync(new Uint8Array(res.rawPayload));
  return Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, strFromU8(bytes)]));
}

const envelope = () =>
  JSON.stringify({
    v: 1,
    kdf: 'PBKDF2-SHA256',
    iter: 600_000,
    salt: Buffer.alloc(16, 1).toString('base64'),
    iv: Buffer.alloc(12, 1).toString('base64'),
    data: Buffer.alloc(48, 1).toString('base64'),
  });

describe('NOTE-25: the file format', () => {
  const note = {
    title: 'Courses: "semaine"',
    type: 'list' as const,
    content: '- [ ] Lait\n  demi-écrémé\n- [x] Pain\n',
    locked: false,
    pinned: true,
    archived: false,
    categories: ['Maison', 'Été'],
    createdAt: new Date('2026-01-02T03:04:05.000Z'),
    updatedAt: new Date('2026-02-03T04:05:06.000Z'),
  };

  it('writes a front matter, and reads back the same note', () => {
    const text = noteToMarkdown(note);
    expect(text.split('\n').slice(0, 3)).toEqual(['---', 'title: "Courses: \\"semaine\\""', 'type: "list"']);
    expect(parseNoteFile('x.md', text)).toEqual(note);
  });

  it('reads plain Markdown and text files from other apps', () => {
    expect(parseNoteFile('folder/Idées.md', '# Idées\nUne ligne')).toMatchObject({
      title: 'Idées',
      type: 'text',
      content: '# Idées\nUne ligne',
      categories: [],
      createdAt: null,
    });
    expect(parseNoteFile('Courses.txt', '- [ ] Lait\r\n- [x] Pain\r\n').type).toBe('list');
    expect(parseNoteFile('a.md', '---\ntitle: Plain YAML\ntype: list\nfavorite: true\n---\nbody')).toMatchObject({
      title: 'Plain YAML',
      type: 'list',
      pinned: true,
      content: 'body',
    });
  });

  it('refuses a "locked" note whose content is not encrypted', () => {
    expect(() => parseNoteFile('a.md', '---\nlocked: true\n---\nmy secret')).toThrow(/not encrypted/);
    expect(parseNoteFile('a.md', `---\nlocked: true\n---\n${envelope()}`).locked).toBe(true);
  });

  it('makes file names from titles', () => {
    expect(fileStem('Courses / semaine?')).toBe('Courses semaine');
    expect(fileStem('   ')).toBe('Untitled');
    expect(fileStem('x'.repeat(100))).toHaveLength(60);
  });
});

describe('NOTE-25: export', () => {
  it('holds the user\'s own notes (archived included, trash and shared notes excluded) and the categories', async () => {
    const home = await createCategory(app, alice, 'Maison', '#E57373');
    await createNote(app, alice, { title: 'Courses', type: 'list', content: '- [ ] Lait', categoryIds: [home.id], pinned: true });
    await createNote(app, alice, { title: 'Courses', content: 'second one' });
    const archived = await createNote(app, alice, { title: 'Vieux' });
    await call(alice, 'PUT', `/notes/${archived.id}/archived`, { archived: true });
    const trashed = await createNote(app, alice, { title: 'Jetée' });
    await call(alice, 'DELETE', `/notes/${trashed.id}`);
    const bobs = await createNote(app, bob, { title: 'De Bob' });
    await share(app, bob, bobs.id, alice, 'editor');

    const files = await exportOf(alice);
    expect(Object.keys(files).sort()).toEqual(['categories.json', 'notes/Courses (2).md', 'notes/Courses.md', 'notes/Vieux.md']);
    expect(files['notes/Courses.md']).toMatch(/^---\ntitle: "Courses"\ntype: "list"\ncategories: \["Maison"\]\nfavorite: true\n/);
    expect(files['notes/Courses.md']!.endsWith('---\n- [ ] Lait')).toBe(true);
    expect(files['notes/Vieux.md']).toContain('archived: true');
    expect(JSON.parse(files['categories.json']!)).toEqual([{ name: 'Maison', color: '#E57373' }]);
  });

  it('needs to be signed in', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/v1/export' })).statusCode).toBe(401);
  });
});

describe('NOTE-25: import', () => {
  it('an export imported by someone else gives the same notes, categories and colors', async () => {
    const home = await createCategory(app, alice, 'Maison', '#E57373');
    await createNote(app, alice, { title: 'Courses', type: 'list', content: '- [ ] Lait', categoryIds: [home.id], pinned: true });
    const old = await createNote(app, alice, { title: 'Vieux', content: 'texte' });
    await call(alice, 'PUT', `/notes/${old.id}/archived`, { archived: true });
    await createNote(app, alice, { title: 'Codes', locked: true, content: envelope() });
    await createCategory(app, bob, 'maison', '#000000'); // matched by name, case ignored

    const files = await exportOf(alice);
    const res = await call(bob, 'POST', '/import', {
      files: Object.entries(files)
        .filter(([name]) => name.startsWith('notes/'))
        .map(([name, content]) => ({ name, content })),
      categories: JSON.parse(files['categories.json']!),
    });
    expect(res.json()).toEqual({ created: 3, skipped: [] });

    const list = (await call(bob, 'GET', '/notes?view=notes')).json().items;
    const courses = list.find((n: { title: string }) => n.title === 'Courses');
    expect(courses).toMatchObject({ type: 'list', pinned: true, categories: [{ name: 'maison', color: '#000000' }] });
    expect(list.find((n: { title: string }) => n.title === 'Codes')).toMatchObject({ locked: true });
    expect((await call(bob, 'GET', '/notes?view=archive')).json().items.map((n: { title: string }) => n.title)).toEqual(['Vieux']);
    const original = (await call(alice, 'GET', `/notes/${old.id}`)).json();
    const copy = (await call(bob, 'GET', '/notes?view=archive')).json().items[0];
    expect(copy.createdAt).toBe(original.createdAt);
    expect(await prisma.category.count({ where: { userId: bob.id } })).toBe(1);
  });

  it('creates missing categories with the given color, or a default one, and reports the files it skips', async () => {
    const res = await call(alice, 'POST', '/import', {
      files: [
        { name: 'a.md', content: '---\ncategories: ["Travail", "Perso"]\n---\nA' },
        { name: 'secret.md', content: '---\nlocked: true\n---\nnot encrypted' },
      ],
      categories: [{ name: 'Travail', color: '#123456' }],
    });
    expect(res.json()).toEqual({
      created: 1,
      skipped: [{ name: 'secret.md', reason: 'marked as locked, but its content is not encrypted' }],
    });
    const categories = (await call(alice, 'GET', '/categories')).json();
    expect(categories.map((c: { name: string; color: string }) => [c.name, c.color])).toEqual([
      ['Travail', '#123456'],
      ['Perso', '#90A4AE'],
    ]);
  });

  it('imported notes are searchable (folded keys written)', async () => {
    await call(alice, 'POST', '/import', { files: [{ name: 'Été.md', content: 'Crème brûlée' }] });
    expect((await call(alice, 'GET', '/notes?q=creme')).json().items).toHaveLength(1);
    expect((await call(alice, 'GET', '/notes?q=ete')).json().items).toHaveLength(1);
  });
});
