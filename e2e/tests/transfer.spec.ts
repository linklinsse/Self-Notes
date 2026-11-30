import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { type ApiUser, card, createNote, registerUser, signIn } from './helpers';

let user: ApiUser;

test.beforeEach(async ({ page, baseURL }) => {
  user = await registerUser(baseURL!, 'iris');
  await signIn(page, user.username);
});

test.afterEach(async () => {
  await user.api.dispose();
});

test('NOTE-25: notes exported as a zip come back when the zip is imported', async ({ page, baseURL }) => {
  await createNote(user, { title: 'Courses', type: 'list', content: '- [ ] Lait\n- [x] Pain' });
  await createNote(user, { title: 'Idées', content: 'Une **idée**' });

  await page.goto('/settings');
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export my notes' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^self-notes-\d{4}-\d{2}-\d{2}\.zip$/);
  const zip = readFileSync((await download.path())!);

  // Someone else imports the zip, and a Markdown file from another app.
  const other = await registerUser(baseURL!, 'jade');
  await page.context().clearCookies();
  await signIn(page, other.username);
  await page.goto('/settings');
  await page.getByLabel('Files to import').setInputFiles([
    { name: 'export.zip', mimeType: 'application/zip', buffer: zip },
    { name: 'Ailleurs.md', mimeType: 'text/markdown', buffer: Buffer.from('# Venue d’ailleurs') },
  ]);
  await expect(page.getByText('3 notes imported')).toBeVisible();

  await page.goto('/');
  await expect(card(page, 'Courses')).toContainText('1/2');
  await expect(card(page, 'Idées')).toBeVisible();
  await expect(card(page, 'Ailleurs')).toBeVisible();
  await other.api.dispose();
});
