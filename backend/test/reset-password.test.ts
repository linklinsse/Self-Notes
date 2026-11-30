import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { generatePassword, resetPassword } from '../src/modules/users/reset-password.js';
import { BODY, type TestUser, createNote, createTestApp, prisma, registerUser, resetDb } from './helpers.js';
import { TEST_DATABASE_URL } from './test-db.js';

let app: App;
let alice: TestUser;

beforeAll(async () => {
  app = await createTestApp();
});
beforeEach(async () => {
  await resetDb();
  alice = await registerUser(app, 'alice');
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const login = (username: string, password: string) =>
  app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: BODY, payload: { username, password } });

describe('AUTH-8: forgotten password, reset by the administrator', () => {
  it('generates 16-character random passwords', () => {
    const a = generatePassword();
    expect(a).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(generatePassword()).not.toBe(a);
  });

  it('sets a new password, signs out every session, and keeps the notes', async () => {
    const note = await createNote(app, alice, { title: 'Gardée' });
    const result = await resetPassword(prisma, '  ALICE ');
    expect(result).toMatchObject({ username: 'alice', sessionsRevoked: 1 });

    expect((await login('alice', 'password123')).statusCode).toBe(401);
    const signedIn = await login('alice', result!.password);
    expect(signedIn.statusCode).toBe(200);
    // The session alice had before is over: its refresh token no longer works.
    const refresh = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: BODY,
      payload: { refreshToken: alice.refreshToken },
    });
    expect(refresh.statusCode).toBe(401);
    const notes = await app.inject({
      method: 'GET',
      url: `/api/v1/notes/${note.id}`,
      headers: { authorization: `Bearer ${signedIn.json().accessToken}` },
    });
    expect(notes.json().title).toBe('Gardée');
  });

  it('returns null for an unknown username', async () => {
    expect(await resetPassword(prisma, 'nobody')).toBeNull();
  });

  it('the command prints the new password, or lists the accounts', () => {
    const run = (...args: string[]) => {
      try {
        return {
          code: 0,
          out: execFileSync('npx', ['tsx', 'src/scripts/reset-password.ts', ...args], {
            env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL, NODE_ENV: 'test' },
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
          }),
        };
      } catch (err) {
        const e = err as { status: number; stdout: string; stderr: string };
        return { code: e.status, out: e.stdout + e.stderr };
      }
    };
    const reset = run('alice');
    expect(reset.code).toBe(0);
    expect(reset.out).toMatch(/^New password for alice: [A-Za-z0-9_-]{16}$/m);
    expect(run('nobody')).toMatchObject({ code: 1, out: expect.stringContaining('No account named "nobody"') });
    expect(run()).toMatchObject({ code: 2, out: expect.stringContaining('  alice') });
  }, 30_000);
});
