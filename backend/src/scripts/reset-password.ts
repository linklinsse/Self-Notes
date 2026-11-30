/**
 * AUTH-8: gives an account a new random password and signs out all its sessions.
 *
 *   docker compose exec -u node backend node dist/scripts/reset-password.js <username>
 *   npm run reset-password -- <username>        (development, uses DATABASE_URL from .env)
 *
 * Without a username, lists the accounts.
 */
import { createPrisma } from '../db.js';
import { resetPassword } from '../modules/users/reset-password.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is not set.');
  process.exit(2);
}
const prisma = createPrisma(databaseUrl);
const username = process.argv[2];

try {
  if (!username) {
    const users = await prisma.user.findMany({ orderBy: { username: 'asc' }, select: { username: true } });
    console.log('Usage: reset-password <username>\n');
    console.log(users.length ? `Accounts:\n${users.map((u) => `  ${u.username}`).join('\n')}` : 'No accounts yet.');
    process.exitCode = 2;
  } else {
    const result = await resetPassword(prisma, username);
    if (!result) {
      console.error(`No account named "${username}". Run the command without a username to list them.`);
      process.exitCode = 1;
    } else {
      console.log(`New password for ${result.username}: ${result.password}`);
      console.log(`${result.sessionsRevoked} session(s) signed out, Android widgets included.`);
      console.log('Give it to them privately; they can change it in Settings > Password.');
      console.log('Notes locked with their own password stay locked: this does not open them.');
    }
  }
} finally {
  await prisma.$disconnect();
}
