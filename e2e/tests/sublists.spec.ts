import { type Page, expect, test } from '@playwright/test';
import { type ApiUser, createNote, registerUser, signIn } from './helpers';

let user: ApiUser;

test.beforeEach(async ({ page, baseURL }) => {
  user = await registerUser(baseURL!, 'lou');
  await signIn(page, user.username);
});

test.afterEach(async () => {
  await user.api.dispose();
});

const savedWith = (page: Page, text: string) =>
  page.waitForResponse((r) => r.request().method() === 'PATCH' && r.ok() && (r.request().postData() ?? '').includes(text));

test('NOTE-28: sub-items fold and unfold, and the fold is kept on the device', async ({ page }) => {
  const note = await createNote(user, {
    title: 'Valise',
    type: 'list',
    content: '- [ ] Habits\n  - [ ] Pulls\n  - [ ] Chaussettes\n- [ ] Livre',
  });
  await page.goto(`/notes/${note.id}`);
  await expect(page.getByText('Pulls')).toBeVisible();
  await page.getByRole('button', { name: 'Hide the items under Habits' }).click();
  await expect(page.getByText('Pulls')).toHaveCount(0);
  await expect(page.locator('.item-hidden-count')).toHaveText(' +2');

  await page.reload();
  await expect(page.getByText('Livre')).toBeVisible();
  await expect(page.getByText('Pulls')).toHaveCount(0);
  await page.getByRole('button', { name: 'Show the items under Habits' }).click();
  await expect(page.getByText('Chaussettes')).toBeVisible();
});

test('NOTE-28: Tab and the level buttons make sub-items', async ({ page }) => {
  const note = await createNote(user, { title: 'Courses', type: 'list', content: '- [ ] Fruits\n- [ ] Pommes\n- [ ] Poires' });
  await page.goto(`/notes/${note.id}`);
  await page.getByText('Pommes').click();
  let saved = savedWith(page, '  - [ ] Pommes');
  await page.getByLabel('Item text').press('Tab');
  await saved;

  await page.getByText('Poires').click();
  saved = savedWith(page, '  - [ ] Poires');
  await page.getByRole('button', { name: 'Move in one level' }).click();
  await saved;
  expect((await (await user.api.get(`/api/v1/notes/${note.id}`)).json()).content).toBe(
    '- [ ] Fruits\n  - [ ] Pommes\n  - [ ] Poires',
  );

  // Shift+Tab brings it back.
  saved = savedWith(page, '- [ ] Poires');
  await page.getByLabel('Item text').press('Shift+Tab');
  await saved;
});
