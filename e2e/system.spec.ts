// Phase 14, one component system on screen: choices open a list (Redesign C: a step in a sheet), meals tick the same way on Today and
// Eat, plan length is one wrapping row, cards are neutral, and arrows are drawn icons.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { addToToday, toTab } from './shell.ts';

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

test('in a sheet, a choice opens its list as a second step, by tap and by keyboard', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await toTab(page, 'Today');
  await addToToday(page);
  const field = page.getByRole('button', { name: /^Type\b/ });
  await expect(field).toContainText('To do');
  await field.click();
  const list = page.getByRole('radiogroup', { name: 'Type' });
  // The list takes the sheet's place, under a header with a back chevron; the form waits behind it.
  await expect(page.locator('#sheet .shead h2')).toHaveText('Type');
  await expect(page.getByRole('button', { name: 'Back to Add to your day' })).toBeVisible();
  await expect(field).toBeHidden();
  await list.getByRole('radio', { name: /^Study/ }).click();
  await expect(list).toHaveCount(0);
  await expect(field).toContainText('Study');
  await expect(field).toBeFocused();
  // Full-size rows, the current one marked with a check (and read out as checked).
  await field.click();
  const opts = list.getByRole('radio');
  for (const b of await opts.all()) expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  const marks = await opts.evaluateAll((els) => els.map((e) => getComputedStyle(e, '::after').content));
  expect(marks.filter((m) => m !== 'none')).toHaveLength(1);
  await expect(list.getByRole('radio', { checked: true })).toHaveText(/^Study/);
  // Keyboard: arrows move the choice, keep the list open and keep focus on it; Escape goes back to the form.
  await expect(list.getByRole('radio', { checked: true })).toBeFocused();
  await page.keyboard.press('ArrowUp'); // Study → Nice to do
  await expect(list).toBeVisible();
  await expect(list.getByRole('radio', { checked: true })).toHaveText(/^Nice to do/);
  await expect(list.getByRole('radio', { checked: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await expect(field).toContainText('Nice to do');
  await expect(field).toBeFocused();
  await expect(page.locator('#sheet')).toBeVisible(); // the sheet stays open
  // Enter on an option picks it and goes back.
  await field.click();
  await list.getByRole('radio', { name: /^To do/ }).focus();
  await page.keyboard.press('Enter');
  await expect(list).toHaveCount(0);
  await expect(field).toContainText('To do');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.context().close();
});

test('meals tick the same way on Eat as on Today', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await toTab(page, 'Eat');
  await expect(page.locator('.hadbtn')).toHaveCount(0);
  const row = page.locator('ul.meals li.row').first();
  const tick = row.locator('button.rowbtn');
  await expect(tick).toHaveAttribute('aria-pressed', /true|false/);
  const t = await row.locator('.tick').boundingBox(),
    w = await row.locator('.what').boundingBox();
  expect((t?.x ?? 999) < (w?.x ?? 0)).toBe(true); // tick on the left, as on Today
  await page.context().close();
});

test('plan length is a list of rows with a check (no chips), in the Plan sheet', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('button[aria-label="Settings"]');
  await page.getByRole('button', { name: /^Targets and dates/ }).click();
  await page.getByRole('button', { name: /^Plan, From/ }).click();
  const g = page.locator('#sheet').getByRole('radiogroup', { name: 'Plan length' });
  expect(await g.evaluate((el) => getComputedStyle(el).flexDirection)).toBe('column');
  await expect(g.locator('.chip')).toHaveCount(0);
  for (const r of await g.getByRole('radio').all()) expect((await r.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await expect(g.getByRole('radio', { checked: true }).locator('.mark svg')).toHaveCount(1);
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
  await toTab(page, 'Today');
  for (const n of ['Last week', 'Next week']) {
    const b = page.locator('.daynav').getByRole('button', { name: n });
    // A chevron and the words, both on show (not an icon alone).
    await expect(b.locator('svg')).toHaveCount(1);
    await expect(b).toHaveText(n);
    // Wide enough to be the words and the chevron, not a chevron alone.
    expect((await b.boundingBox())?.width ?? 0).toBeGreaterThan(70);
  }
  await page.context().close();
});

test('meal defaults pick from a list in a sheet, one at a time', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('button[aria-label="Settings"]');
  await page.getByRole('button', { name: /^Meals\b/ }).click();
  const mon = page.getByRole('button', { name: /^Monday\b/ }),
    tue = page.getByRole('button', { name: /^Tuesday\b/ });
  await mon.click();
  const monList = page.locator('#sheet').getByRole('radiogroup', { name: 'Monday, breakfast' });
  const pick = monList.getByRole('radio', { name: 'Eating out' });
  await pick.click();
  await expect(monList).toHaveCount(0);
  await expect(mon).toContainText('Eating out');
  await expect(mon).not.toContainText('Choose');
  await mon.click();
  await expect(monList.getByRole('radio', { name: 'Eating out' })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await tue.click();
  await expect(monList).toHaveCount(0);
  await expect(page.locator('#sheet').getByRole('radiogroup', { name: 'Tuesday, breakfast' })).toBeVisible();
  await page.context().close();
});

test('copying a day never copies it onto itself', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('button[aria-label="Settings"]');
  await page.getByRole('button', { name: /^Schedule/ }).click();
  // Monday is on screen, so "copy to" starts on Tuesday and Monday isn't offered; then pick Tuesday to edit.
  const sheet = page.locator('#sheet');
  await page.getByRole('button', { name: 'Copy Monday to another day' }).click();
  const to = sheet.getByRole('radiogroup', { name: "Copy Monday's schedule to" });
  await expect(to.getByRole('radio', { name: 'Tuesday' })).toHaveAttribute('aria-checked', 'true');
  await expect(to.getByRole('radio', { name: 'Monday' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('radio', { name: 'Tuesday', exact: true }).click();
  await page.getByRole('button', { name: 'Copy Tuesday to another day' }).click();
  const to2 = sheet.getByRole('radiogroup', { name: "Copy Tuesday's schedule to" });
  await expect(to2.getByRole('radio', { name: 'Tuesday' })).toHaveCount(0);
  await expect(to2.getByRole('radio', { checked: true })).toHaveCount(1);
  await page.context().close();
});

test('accordions and settings rows draw their icons, and the back button says where it goes', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await toTab(page, 'Train');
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
  await page.click('button[aria-label="Settings"]');
  // Each row has its icon in a tile, and a chevron at the end.
  const row = page.locator('#app button[data-opener^="page-"]').first();
  await expect(row.locator('.itile svg.ic')).toHaveCount(1);
  await expect(row.locator(':scope > svg.ic')).toHaveCount(1);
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
  await page.click('button[aria-label="Settings"]');
  await page.getByRole('button', { name: /^Workouts\b/ }).click();
  // The first exercise of the workout (the exercise list is a grouped list now).
  await page.locator('ul.rows li.row > button.rowbtn').first().click();
  const field = page.getByRole('button', { name: /^Which weeks\b/ });
  await expect(field).toContainText('All 6 weeks');
  await field.click();
  const list = page.getByRole('radiogroup', { name: 'Which weeks' });
  const two = list.getByRole('radio', { name: /^Block 2 only/ });
  await expect(two).toHaveAttribute('aria-disabled', 'true');
  await expect(two).toContainText('not in a 6-week plan');
  await two.click({ force: true }); // a tap anyway does nothing
  await expect(list).toBeVisible(); // nothing picked, the list stays open
  await expect(list.getByRole('radio', { checked: true })).toHaveText('All 6 weeks');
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
