import { expect, test } from '@playwright/test';
import { type ApiUser, registerUser, signIn } from './helpers';

let user: ApiUser;

test.beforeEach(async ({ page, baseURL }) => {
  user = await registerUser(baseURL!, 'max');
  await signIn(page, user.username);
});

test.afterEach(async () => {
  await user.api.dispose();
});

// On Android, ShareIntents turns "Share > Self-Notes" into this path; the web part is the same.
test('NOTE-29: text shared from another app becomes a new note', async ({ page }) => {
  await page.goto(`/notes/new?type=text&title=${encodeURIComponent('Article')}&text=${encodeURIComponent('À lire\nhttps://example.com')}`);
  await page.waitForURL(/\/notes\/[0-9a-f-]{36}$/);
  await expect(page.getByLabel('Title')).toHaveValue('Article');
  await expect(page.getByRole('link', { name: 'https://example.com' })).toBeVisible();
  // Kept as it came: no Cancel that would delete it.
  await expect(page.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  const notes = (await (await user.api.get('/api/v1/notes')).json()).items;
  expect(notes).toHaveLength(1);
  expect(notes[0].preview).toContain('À lire');
});
