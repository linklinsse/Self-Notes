/**
 * AUTH-8: forgotten password. Self-Notes sends no email, so the server's administrator resets a
 * password from the server (src/scripts/reset-password.ts): the account gets a new random
 * password and every one of its sessions is signed out. Its notes are kept, but notes locked with
 * a password (NOTE-17) keep their own, separate password: this cannot open them.
 */
import { randomBytes } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { hashPassword } from '../../lib/passwords.js';

/** 16 characters from 12 random bytes (96 bits), letters, digits, - and _. */
export function generatePassword(): string {
  return randomBytes(12).toString('base64url');
}

/** Sets a new random password and revokes every session. Null if no account has that username. */
export async function resetPassword(
  prisma: PrismaClient,
  username: string,
): Promise<{ username: string; password: string; sessionsRevoked: number } | null> {
  const user = await prisma.user.findUnique({ where: { username: username.trim().toLowerCase() } });
  if (!user) return null;
  const password = generatePassword();
  const passwordHash = await hashPassword(password);
  const [, revoked] = await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash } }),
    prisma.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
  return { username: user.username, password, sessionsRevoked: revoked.count };
}
