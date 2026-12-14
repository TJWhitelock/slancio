// Phase 14, one component system on screen: choices open a list (Redesign C: a step in a sheet), meals tick the same way on Today and
// Eat, plan length is one wrapping row, cards are neutral, and arrows are drawn icons.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { addToToday, toTab, openSettings, goTab } from './shell.ts';

const USER = 'system@example.com';
async function open(browser: Browser, baseURL: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: USER, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('I was sent a profile file');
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
  // The mark is drawn once the list has its choice: wait for it rather than look the instant the list opens.
  await expect
    .poll(async () =>
      (await opts.evaluateAll((els) => els.map((e) => getComputedStyle(e, '::after').content))).filter(
        (m) => m !== 'none',
      ),
    )
    .toHaveLength(1);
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

test('meal rows work the same way on Eat as on Today: the tick on the left, and a tap opens the meal', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await toTab(page, 'Nutrition');
  await expect(page.locator('.hadbtn')).toHaveCount(0);
  const row = page.locator('ul.meals li.row').first();
  // A meal is an idea until you say what you had (Phase I): the row opens its sheet, it isn't a toggle.
  const rowBtn = row.locator('button.rowbtn');
  await expect(rowBtn).toHaveAttribute('aria-haspopup', 'dialog');
  await expect(rowBtn).not.toHaveAttribute('aria-pressed', /.*/);
  const t = await row.locator('.tick').boundingBox(),
    w = await row.locator('.what').boundingBox();
  expect((t?.x ?? 999) < (w?.x ?? 0)).toBe(true); // tick on the left, as on Today
  await rowBtn.click();
  await expect(page.locator('#sheet').getByRole('heading', { name: 'Breakfast' })).toBeVisible();
  await page.context().close();
});

test('the length of training is a list of rows with a check (no chips), in Settings → Goals', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  // Phase K: how long training runs is a goal, ongoing or a length; on Your programme since 14 Dec.
  await page.goto('/#exercise/programme');
  const g = page.locator('#app').getByRole('radiogroup', { name: 'How long it runs' });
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
  for (const t of ['Today', 'Exercise', 'Nutrition']) {
    await goTab(page, t);
    const bgs = await page
      .locator('#app .card')
      .evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
    expect(
      bgs.every((b) => b === card),
      `${t}: every card plain`,
    ).toBe(true);
  }
  await toTab(page, 'Today');
  // Phase L1 (the owner's Option A): the week arrows are chevrons at the strip's ends, named for screen readers, with
  // a tap area as tall as the days (no row of words of their own any more).
  for (const n of ['Last week', 'Next week']) {
    const b = page.locator('.daynav').getByRole('button', { name: n });
    await expect(b.locator('svg')).toHaveCount(1);
    await expect(b).toHaveAccessibleName(n);
    const box = await b.boundingBox();
    expect((box?.width ?? 0) * (box?.height ?? 0)).toBeGreaterThanOrEqual(44 * 44);
  }
  await page.context().close();
});

test('a pinned favourite is picked from lists in a sheet, and unpinning it can be undone', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  // Settings › Nutrition › Diet › Meal preferences (14 Dec).
  await page.goto('/#more/mealprefs');
  const sheet = page.locator('#sheet');
  await page.getByRole('button', { name: 'Pin a favourite' }).click();
  await expect(sheet.getByRole('button', { name: 'Pin', exact: true })).toBeDisabled();
  await sheet.getByRole('button', { name: /^Favourite/ }).click();
  await sheet.getByRole('radio', { name: 'Eating out' }).click();
  await sheet.getByLabel('Monday', { exact: true }).check();
  await sheet.getByRole('button', { name: 'Pin', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  // (Sunday's dinner out, from the starter plan, is a pin too.)
  const pinned = page.locator('.row', { hasText: 'Breakfast · Mon' });
  await expect(pinned).toContainText('Breakfast · Mon');
  await page.getByRole('button', { name: /^Unpin Eating out \(Breakfast/ }).click();
  await expect(pinned).toHaveCount(0);
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await expect(pinned).toContainText('Breakfast · Mon');
  await page.context().close();
});

test('copying a day never copies it onto itself', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await openSettings(page);
  await page.getByRole('button', { name: /^Your week/ }).click(); // Settings' Your week row opens the week (14 Dec)
  await page.getByRole('button', { name: /^Monday/ }).click();
  // Monday is on screen, so "copy to" offers every day but Monday, and nothing until a day is ticked.
  const sheet = page.locator('#sheet');
  await page.getByRole('button', { name: 'Copy to other days…' }).click();
  await expect(sheet.getByRole('heading', { name: 'Copy Monday' })).toBeVisible();
  await expect(sheet.getByLabel('Monday', { exact: true })).toHaveCount(0);
  await expect(sheet.getByLabel('Tuesday', { exact: true })).not.toBeChecked();
  await expect(sheet.getByRole('button', { name: 'Copy', exact: true })).toBeDisabled();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('radio', { name: 'Tuesday', exact: true }).click();
  await page.getByRole('button', { name: 'Copy to other days…' }).click();
  await expect(sheet.getByRole('heading', { name: 'Copy Tuesday' })).toBeVisible();
  await expect(sheet.getByLabel('Tuesday', { exact: true })).toHaveCount(0);
  await expect(sheet.getByLabel('Monday', { exact: true })).toBeVisible();
  await page.context().close();
});

test('accordions and settings rows draw their icons, and the back button says where it goes', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  // An accordion: Rules for every session, on Your programme (the lift days left the tab on 14 Dec).
  await page.goto('/#exercise/programme');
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
  await openSettings(page);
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
  // A 6-week training goal has no block 2 (blocks come from training's dated goal, K-int r1b #3).
  const prof = JSON.parse(fixtureProfile());
  const n = new Date(),
    mon = new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7), 12),
    iso = (d: Date): string =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  prof.docs.cfg.data.goals = {
    v: 1,
    training: {
      kind: 'dated',
      start: iso(mon),
      end: iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 41, 12)),
      phases: { settleIn: 1, lighter: [] },
      set: iso(mon),
    },
    study: { kind: 'ongoing' },
    eating: { kind: 'ongoing' },
  };
  await page.getByText('I was sent a profile file').click();
  // As a backup, so its goals load as they are (a setup file carries none).
  delete prof.kind;
  prof.exported = iso(n);
  await page.fill('textarea[aria-label="Profile text"]', JSON.stringify(prof));
  await page.click('text=Import and start');
  await expect(page.locator('#tabs')).toBeVisible();
  await openSettings(page);
  // Since 14 Dec: Settings → Exercise → Your programme, then a workout.
  await page.getByRole('button', { name: /^Exercise/ }).click();
  await page.getByRole('button', { name: /^Your programme/ }).click();
  await page.locator('#app section[aria-labelledby="pg-wk"]').getByRole('button').first().click();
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
