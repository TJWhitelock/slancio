// Set-up (Phase G): the old "Your week" step is three steps (your day, training, study), each left out while its
// area is switched off, and every picker on a set-up page opens in a sheet, never inline below its field.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { pickDate } from './pick.ts';

async function open(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'Build my plan' }).click();
  return page;
}
async function setSwitch(page: Page, name: string, on: boolean): Promise<void> {
  const sw = page.getByRole('switch', { name: new RegExp(`^${name}`) });
  if ((await sw.getAttribute('aria-checked')) !== String(on)) await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', String(on));
}
const h1 = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });

test('set-up: the week is three steps, and pickers open in sheets', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'setupsteps@example.com');
  const next = page.getByRole('button', { name: 'Next', exact: true });
  // What to track, your day, training, study, goal and targets, and the check.
  await expect(page.locator('.stepbar span')).toHaveCount(6);
  await expect(page.locator('.stepbar')).toHaveAttribute('aria-label', 'Step 1 of 6');
  // The step's heading says which step it is, as the focus lands on it and passes over the step bar (G r1a #2).
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Step 1 of 6: What to track');
  await next.click();
  await expect(h1(page, 'Your day')).toBeFocused();
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Step 2 of 6: Your day');
  await expect(page.locator('.stepbar')).toHaveAttribute('aria-label', 'Step 2 of 6');
  await expect(page.getByLabel('Wake up')).toBeVisible();
  await expect(page.getByLabel('Session length (min)')).toHaveCount(0);
  await next.click();
  await expect(h1(page, 'Training')).toBeFocused();
  await expect(page.getByLabel('Session length (min)')).toBeVisible();
  await expect(page.getByLabel('Study hours a week')).toHaveCount(0);
  await next.click();
  await expect(h1(page, 'Your study')).toBeFocused();
  await expect(page.getByLabel('Study hours a week')).toHaveValue('5');
  await expect(page.getByLabel('Exam name')).toHaveAttribute('placeholder', 'e.g. Practice Exam');
  // The exam date opens a sheet with the calendar; nothing opens below the field.
  await page.getByRole('button', { name: /^Exam date/ }).click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('group', { name: 'Exam date: choose a date' })).toBeVisible();
  await expect(page.locator('#app').getByRole('group', { name: 'Exam date: choose a date' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Exam date/ })).toBeFocused();
  const later = await page.evaluate(() => {
    const d = new Date();
    d.setHours(12);
    d.setDate(d.getDate() + 70);
    return d.toISOString().slice(0, 10);
  });
  await pickDate(page, 'Exam date', later);
  await expect(page.getByRole('button', { name: /^Exam date/ })).not.toContainText('Not set');
  await next.click();
  await expect(h1(page, 'Goal and targets')).toBeFocused();
  // The plan's length and the formula's choices are sheets too.
  await page.getByRole('button', { name: /^Plan length/ }).click();
  await sheet.getByRole('radio', { name: '16 weeks' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Plan length/ })).toContainText('16 weeks');
  await page.getByRole('button', { name: /^Sex/ }).click();
  await expect(sheet.getByRole('radiogroup', { name: 'Sex' })).toBeVisible();
  await sheet.getByRole('radio', { name: 'Female' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Sex/ })).toContainText('Female');
  await page.getByRole('button', { name: /^Plan start date/ }).click();
  await expect(sheet.getByRole('group', { name: 'Plan start date: choose a date' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await next.click();
  await expect(h1(page, 'Check your plan')).toBeFocused();
  await expect(page.getByText(/16 weeks, ending /)).toBeVisible();
  // Back walks the same steps.
  const back = page.getByRole('button', { name: 'Back' });
  await back.click();
  await back.click();
  await expect(h1(page, 'Your study')).toBeFocused();
  await page.context().close();
});

test('set-up: a step for an area switched off is skipped', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'setupskip@example.com');
  const next = page.getByRole('button', { name: 'Next', exact: true }),
    back = page.getByRole('button', { name: 'Back' });
  await setSwitch(page, 'Training', false);
  await expect(page.locator('.stepbar span')).toHaveCount(5);
  await next.click();
  await expect(h1(page, 'Your day')).toBeVisible();
  await next.click();
  await expect(h1(page, 'Your study')).toBeVisible();
  await back.click();
  await back.click();
  await setSwitch(page, 'Study', false);
  await expect(page.locator('.stepbar span')).toHaveCount(4);
  await next.click();
  await next.click();
  await expect(h1(page, 'Goal and targets')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Step 3 of 4: Goal and targets');
  await expect(page.locator('.stepbar')).toHaveAttribute('aria-label', 'Step 3 of 4');
  await back.click();
  await expect(h1(page, 'Your day')).toBeVisible();
  // Switching training back on brings its step back, in its place.
  await back.click();
  await setSwitch(page, 'Training', true);
  await expect(page.locator('.stepbar span')).toHaveCount(5);
  await next.click();
  await next.click();
  await expect(h1(page, 'Training')).toBeVisible();
  await next.click();
  await expect(h1(page, 'Goal and targets')).toBeVisible();
  await next.click();
  await page.getByRole('button', { name: 'Create my plan' }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  await page.context().close();
});

test('set-up: Goal and targets keeps one helper line; the rest is behind info buttons (G review r1a #4, #7)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'setuphelp@example.com');
  const next = page.getByRole('button', { name: 'Next', exact: true });
  for (let i = 0; i < 4; i++) await next.click();
  await expect(h1(page, 'Goal and targets')).toBeVisible();
  // The one helper line: these are starting points, not medical advice.
  await expect(page.getByText(/not medical advice/)).toHaveCount(1);
  for (const gone of [/^If you skip this/, /Only the weekly average/, /Mifflin/, /^Fill in age/])
    await expect(page.locator('#app').getByText(gone)).toHaveCount(0);
  // What would be used, as a value line.
  await expect(page.getByText(/^Starting targets: .*100 g protein a day$/)).toBeVisible();
  // No brackets in labels.
  await expect(page.getByLabel('Steps a day', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Sex/ })).toHaveAccessibleName(/^Sex(,|$| Choose)/);
  await page.getByRole('button', { name: 'How this is worked out' }).click();
  const sheet = page.locator('#sheet');
  await expect(sheet).toContainText('Mifflin–St Jeor');
  await expect(sheet).toContainText('Fill in age, height and weight');
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'How this is worked out' })).toBeFocused();
  await page.getByRole('button', { name: 'About daily habits' }).click();
  await expect(sheet).toContainText('Only the weekly average weight counts');
  await expect(sheet).toContainText('Set steps a day to 0');
  await sheet.getByRole('button', { name: 'Done' }).click();
  // The check step counts in words: "three weights sessions" (r1a #5).
  await next.click();
  await expect(page.getByText(/Each week: three weights sessions/)).toBeVisible();
  await page.context().close();
});
