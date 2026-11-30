import { expect, test } from '@playwright/test';
import { type ApiUser, createNote, registerUser, signIn } from './helpers';

let user: ApiUser;

test.beforeEach(async ({ page, baseURL }) => {
  user = await registerUser(baseURL!, 'hugo');
  await signIn(page, user.username);
});

test.afterEach(async () => {
  await user.api.dispose();
});

test('NOTE-24: the history shows an earlier version, which can be restored', async ({ page }) => {
  const note = await createNote(user, { title: 'Recette', content: 'Farine et **oeufs**' });
  const res = await user.api.patch(`/api/v1/notes/${note.id}`, { data: { version: 1, content: 'Tout autre chose' } });
  expect(res.ok()).toBe(true);

  await page.goto(`/notes/${note.id}`);
  await expect(page.getByText('Tout autre chose')).toBeVisible();
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: 'History' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: /Farine et oeufs/ }).click();
  await expect(dialog.locator('strong', { hasText: 'oeufs' })).toBeVisible();

  await dialog.getByRole('button', { name: 'Restore this version' }).click();
  await expect(page.getByText('Earlier version restored')).toBeVisible();
  await expect(page.locator('.markdown strong', { hasText: 'oeufs' })).toBeVisible();
  const saved = await (await user.api.get(`/api/v1/notes/${note.id}`)).json();
  expect(saved).toMatchObject({ content: 'Farine et **oeufs**', version: 3 });

  // The replaced state is in the history now.
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: 'History' }).click();
  await expect(dialog.getByRole('button', { name: /Tout autre chose/ })).toBeVisible();
});
