// Phase 14, one component system on screen: choices open a list like the pickers, meals tick the same way on Today and
// Eat, plan length is one wrapping row, cards are neutral, and arrows are drawn icons.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';

const USER = 'system@example.com';
async function open(browser: Browser, baseURL: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: USER, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('Import a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
    await page.click('text=Import and start');
  }
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}

test('a choice opens a list below it, by tap and by keyboard', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#tabs button:has-text("Today")');
  await page.getByRole('button', { name: /Add something to today/ }).click();
  const field = page.getByRole('button', { name: /^Type\b/ });
  await expect(field).toContainText('To do');
  await field.click();
  const list = page.getByRole('radiogroup', { name: 'Type' });
  await list.getByRole('radio', { name: /^Study/ }).click();
  await expect(list).toHaveCount(0);
  await expect(field).toContainText('Study');
  // The list looks like the pickers: full-size options, the current one filled.
  await field.click();
  const opts = list.getByRole('radio');
  for (const b of await opts.all()) expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  const fill = await opts.evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
  const on = await list.getByRole('radio', { checked: true }).evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(fill.filter((b) => b === on)).toHaveLength(1);
  // Keyboard: arrows move the choice, keep the list open and keep focus on it; Escape closes it.
  await list.getByRole('radio', { checked: true }).focus();
  await page.keyboard.press('ArrowUp'); // Study → Nice to do
  await expect(list).toBeVisible();
  await expect(field).toContainText('Nice to do');
  await expect(list.getByRole('radio', { checked: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await expect(field).toBeFocused();
  await expect(page.locator('#sheet')).toBeVisible(); // the sheet stays open
  // Enter on an option picks it and closes the list.
  await field.click();
  await list.getByRole('radio', { name: /^To do/ }).focus();
  await page.keyboard.press('Enter');
  await expect(list).toHaveCount(0);
  await expect(field).toContainText('To do');
  // Opening another field closes this one: one list open at a time.
  await field.click();
  await expect(list).toBeVisible();
  await page.getByRole('button', { name: /^Start\b/ }).click();
  await expect(list).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.context().close();
});

test('meals tick the same way on Eat as on Today', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#tabs button:has-text("Eat")');
  await expect(page.locator('.hadbtn')).toHaveCount(0);
  const row = page.locator('ul.meals li.row').first();
  const tick = row.locator('button.rowbtn');
  await expect(tick).toHaveAttribute('aria-pressed', /true|false/);
  const t = await row.locator('.tick').boundingBox(),
    w = await row.locator('.what').boundingBox();
  expect((t?.x ?? 999) < (w?.x ?? 0)).toBe(true); // tick on the left, as on Today
  await page.context().close();
});

test('plan length is one wrapping row of choices', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#top button[aria-label="Settings"]');
  await page.getByRole('button', { name: /^Targets and dates/ }).click();
  const g = page.getByRole('radiogroup', { name: 'How long is your plan?' });
  expect(await g.evaluate((el) => getComputedStyle(el).display)).toBe('flex');
  await page.context().close();
});

test('cards are neutral, the open tab keeps its colour, and arrows are drawn', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  const card = await page.evaluate(() => {
    const i = document.createElement('i');
    i.style.color = 'var(--card)';
    document.body.append(i);
    const c = getComputedStyle(i).color;
    i.remove();
    return c;
  });
  for (const t of ['Today', 'Train', 'Eat']) {
    await page.click(`#tabs button:has-text("${t}")`);
    const bgs = await page
      .locator('#app .card')
      .evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
    expect(
      bgs.every((b) => b === card),
      `${t}: every card plain`,
    ).toBe(true);
  }
  await page.click('#tabs button:has-text("Today")');
  for (const n of ['Previous week', 'Next week']) {
    const b = page.locator('.daynav').getByRole('button', { name: n });
    await expect(b.locator('svg')).toHaveCount(1);
    expect((await b.textContent())?.trim()).toBe('');
  }
  await page.context().close();
});

test('meal defaults pick from a list, one list open at a time', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#top button[aria-label="Settings"]');
  await page.getByRole('button', { name: /^Meals\b/ }).click();
  const mon = page.getByRole('button', { name: /^Monday\b/ }),
    tue = page.getByRole('button', { name: /^Tuesday\b/ });
  await mon.click();
  const monList = page.getByRole('radiogroup', { name: 'Monday' });
  const pick = monList.getByRole('radio', { name: 'Eating out' });
  await pick.click();
  await expect(monList).toHaveCount(0);
  await expect(mon).toContainText('Eating out');
  await expect(mon).not.toContainText('Choose');
  await mon.click();
  await tue.click();
  await expect(monList).toHaveCount(0);
  await expect(page.getByRole('radiogroup', { name: 'Tuesday' })).toBeVisible();
  await page.context().close();
});

test('copying a day never copies it onto itself', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#top button[aria-label="Settings"]');
  await page.getByRole('button', { name: /^Daily schedule/ }).click();
  // Monday is on screen, so "copy to" starts on Tuesday; then pick Tuesday to edit.
  await expect(page.getByRole('button', { name: /^Copy Monday's schedule to/ })).toContainText('Tuesday');
  await page.getByRole('button', { name: 'Tue', exact: true }).click();
  const to = page.getByRole('button', { name: /^Copy Tuesday's schedule to/ });
  await expect(to).not.toContainText('Tuesday');
  await expect(to).not.toContainText('Choose');
  await page.context().close();
});

test('accordions and settings rows draw their icons, and the back button says where it goes', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#tabs button:has-text("Train")');
  const acc = page.locator('button.acch').first();
  await expect(acc.locator('svg.ic')).toHaveCount(1);
  expect(await acc.evaluate((e) => getComputedStyle(e, '::after').content)).toMatch(/^(none|normal)$/);
  // Plus when closed, minus when open, and it changes when tapped.
  const icon = async (): Promise<[string | null, string | null]> => [
    await acc.getAttribute('aria-expanded'),
    await acc.locator('svg.ic path').getAttribute('d'),
  ];
  const before = await icon();
  await acc.click();
  const after = await icon();
  for (const [open, d] of [before, after]) expect(d).toBe(open === 'true' ? 'M5 12h14' : 'M12 5v14M5 12h14');
  expect(after[0]).not.toBe(before[0]);
  await page.click('#top button[aria-label="Settings"]');
  const row = page.locator('button.navrow').first();
  await expect(row.locator('svg.ic')).toHaveCount(1);
  await row.click();
  await expect(page.getByRole('button', { name: 'Back to Settings' })).toBeVisible();
  await page.context().close();
});

test('an option a plan cannot use is shown greyed out, and taps and arrows pass over it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'shortplan@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  // A 6-week plan has no block 2.
  const prof = JSON.parse(fixtureProfile());
  prof.docs.cfg.data.settings.weeks = 6;
  await page.getByText('Import a profile file').click();
  await page.fill('textarea[aria-label="Profile text"]', JSON.stringify(prof));
  await page.click('text=Import and start');
  await expect(page.locator('#tabs')).toBeVisible();
  await page.click('#top button[aria-label="Settings"]');
  await page.getByRole('button', { name: /^Workouts\b/ }).click();
  await page.locator('.card .rows button').first().click();
  const field = page.getByRole('button', { name: /^Which weeks\b/ });
  await expect(field).toContainText('All 6 weeks');
  await field.click();
  const list = page.getByRole('radiogroup', { name: 'Which weeks' });
  const two = list.getByRole('radio', { name: /^Block 2 only/ });
  await expect(two).toHaveAttribute('aria-disabled', 'true');
  await expect(two).toContainText('not in a 6-week plan');
  await two.click({ force: true }); // a tap anyway does nothing
  await expect(list).toBeVisible(); // nothing picked, the list stays open
  await expect(field).toContainText('All 6 weeks');
  // Down from the first option lands on block 1 and stops there; it never reaches the greyed one.
  await list.getByRole('radio', { checked: true }).focus();
  await page.keyboard.press('ArrowDown');
  const one = list.getByRole('radio', { name: /^Block 1/ });
  await expect(one).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(one).toHaveAttribute('aria-checked', 'true');
  await expect(one).toBeFocused();
  await page.keyboard.press('End');
  await expect(one).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowUp');
  await expect(list.getByRole('radio', { name: 'All 6 weeks' })).toHaveAttribute('aria-checked', 'true');
  await ctx.close();
});
