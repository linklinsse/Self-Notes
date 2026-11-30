import { expect, test } from '@playwright/test';
import { type ApiUser, card, createNote, registerUser, signIn } from './helpers';

let user: ApiUser;

test.beforeEach(async ({ page, baseURL }) => {
  user = await registerUser(baseURL!, 'tess');
  await signIn(page, user.username);
});

test.afterEach(async () => {
  await user.api.dispose();
});

test('NOTE-22: a deleted note goes to the trash, comes back with Undo or Restore, and can be deleted for good', async ({
  page,
}) => {
  const note = await createNote(user, { title: 'Brouillon', content: 'à jeter' });
  await createNote(user, { title: 'Gardée' });

  await page.goto(`/notes/${note.id}`);
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Move to trash' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(card(page, 'Brouillon')).toHaveCount(0);

  // Undo, from the toast.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(card(page, 'Brouillon')).toBeVisible();

  await page.goto(`/notes/${note.id}`);
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Move to trash' }).click();
  await expect(card(page, 'Brouillon')).toHaveCount(0);

  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Trash' }).click();
  await expect(page.getByText('deleted for good after 7 days')).toBeVisible();
  await expect(card(page, 'Brouillon')).toContainText('à jeter');
  await expect(card(page, 'Gardée')).toHaveCount(0);

  await card(page, 'Brouillon').getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByText('The trash is empty')).toBeVisible();
  await page.goto('/');
  await expect(card(page, 'Brouillon')).toBeVisible();

  // Deleted for good, from the trash.
  await user.api.delete(`/api/v1/notes/${note.id}`);
  await page.goto('/trash');
  await card(page, 'Brouillon').getByRole('button', { name: 'Delete for good' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete for good' }).click();
  await expect(page.getByText('The trash is empty')).toBeVisible();
  expect((await user.api.get(`/api/v1/notes/${note.id}?trashed=true`)).status()).toBe(404);
});

test('NOTE-22: Empty trash deletes every note of the trash', async ({ page }) => {
  for (const title of ['Un', 'Deux']) {
    const note = await createNote(user, { title });
    await user.api.delete(`/api/v1/notes/${note.id}`);
  }
  await page.goto('/trash');
  await expect(page.locator('.note-card')).toHaveCount(2);
  await page.getByRole('button', { name: 'Empty trash' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Empty trash' }).click();
  await expect(page.getByText('The trash is empty')).toBeVisible();
});

test('NOTE-23: an archived note leaves the grid, waits in the archive, and comes back', async ({ page }) => {
  const note = await createNote(user, { title: 'Vacances 2025' });
  await page.goto(`/notes/${note.id}`);
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(card(page, 'Vacances 2025')).toHaveCount(0);

  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  await expect(page).toHaveURL(/\/archive$/);
  await card(page, 'Vacances 2025').click();
  await expect(page.getByText('Archived', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Unarchive' }).click();
  await expect(page.getByText('Back in your notes')).toBeVisible();
  await page.goto('/');
  await expect(card(page, 'Vacances 2025')).toBeVisible();
});
