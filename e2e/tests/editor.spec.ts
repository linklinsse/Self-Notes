import { type Page, expect, test } from '@playwright/test';
import { type ApiUser, card, createNote, registerUser, signIn } from './helpers';

let user: ApiUser;

test.beforeEach(async ({ page, baseURL }) => {
  user = await registerUser(baseURL!, 'kim');
  await signIn(page, user.username);
});

test.afterEach(async () => {
  await user.api.dispose();
});

const savedWith = (page: Page, text: string) =>
  page.waitForResponse((r) => r.request().method() === 'PATCH' && r.ok() && (r.request().postData() ?? '').includes(text));

test('NOTE-27: the toolbar formats the selection', async ({ page }) => {
  const note = await createNote(user, { title: 'Format', content: 'Lait\nPain' });
  await page.goto(`/notes/${note.id}`);
  await page.getByRole('button', { name: 'Edit' }).click();
  const area = page.getByLabel('Note content');
  await area.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, 4));
  await page.getByRole('button', { name: 'Bold' }).click();
  await expect(area).toHaveValue('**Lait**\nPain');
  // Ctrl+Z undoes it: the browser's own history is kept.
  await area.press('Control+z');
  await expect(area).toHaveValue('Lait\nPain');

  await area.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, el.value.length));
  const saved = savedWith(page, '- [ ] Pain');
  await page.getByRole('button', { name: 'Checkbox' }).click();
  await expect(area).toHaveValue('- [ ] Lait\n- [ ] Pain');
  await saved;
});

test('NOTE-26: Make a copy opens a copy of the note', async ({ page }) => {
  const note = await createNote(user, { title: 'Valise', type: 'list', content: '- [ ] Brosse à dents' });
  await page.goto(`/notes/${note.id}`);
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Make a copy' }).click();
  await expect(page.getByText('Copy made')).toBeVisible();
  await expect(page).not.toHaveURL(new RegExp(note.id));
  await expect(page.getByLabel('Title')).toHaveValue('Valise (copy)');
  await page.goto('/');
  await expect(card(page, 'Valise')).toBeVisible();
  await expect(card(page, 'Valise (copy)')).toContainText('Brosse à dents');
});
