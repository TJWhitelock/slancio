// G2 (Tom, 30 Dec) on a 390 px phone, light and dark: Work asks the Pattern first, unanswered, with nothing under it;
// a rota of days on and off with named shifts (Day and Night), each day on given its shift, the cycle at a glance and
// the next two weeks by name; Plan week shows the names, Today doesn't. Made-up data only; the pictures go to
// shots/g2, which Playwright leaves alone.
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { fixturePlan, seed, who } from './fixture.ts';
import { openSettings, said, toTab } from './shell.ts';
import { pickChoice, pickDate, pickTime } from './pick.ts';

const SHOTS = 'shots/g2';
/** Monday of this week at a time. */
function monday(h: number, m: number): Date {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7), h, m);
}
const isoOf = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** A plan with no work in it: no Work blocks, no hours stored. */
const noWork = (): string =>
  fixturePlan(undefined, (c) => {
    for (const d of Object.keys(c.schedule)) {
      const n = Number(d);
      c.schedule[n] = (c.schedule[n] ?? []).filter((b) => b.label !== 'Work');
    }
  });
async function open(browser: Browser, baseURL: string, user: string, scheme: 'light' | 'dark'): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: scheme,
  });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.install({ time: monday(8, 0) });
  await seed(page, noWork());
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
async function shoot(page: Page, name: string, at?: Locator): Promise<void> {
  await at?.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}
/** Every button in the work editor at least 44 px each way. */
async function targets(page: Page): Promise<void> {
  for (const b of await page.locator('#app .workedit button:visible').all()) {
    const r = await b.boundingBox();
    if (!r) continue;
    const name = (await b.getAttribute('aria-label')) ?? (await b.innerText());
    expect.soft(Math.round(r.height), `${name} height`).toBeGreaterThanOrEqual(44);
    expect.soft(Math.round(r.width), `${name} width`).toBeGreaterThanOrEqual(44);
  }
}

for (const scheme of ['light', 'dark'] as const) {
  test(`work: the Pattern first, then a rota of named shifts, by name in Plan week (${scheme})`, async ({
    browser,
    baseURL,
  }) => {
    if (!baseURL) throw new Error('no baseURL');
    const page = await open(browser, baseURL, `shiftnames${scheme === 'dark' ? 'd' : 'l'}@example.com`, scheme);
    const app = page.locator('#app');
    await openSettings(page);
    await app.getByRole('button', { name: /^Your day/ }).tap();
    await app.getByRole('button', { name: 'Work, None' }).tap();
    // The Pattern first, unanswered, with nothing under it; Save asks for it.
    await expect(app.getByRole('button', { name: 'Pattern Choose' })).toBeVisible();
    await expect(app.getByText('Which days?')).toHaveCount(0);
    await expect(app.getByRole('radiogroup', { name: 'How it repeats' })).toHaveCount(0);
    await expect(app.locator('.worknext li')).toHaveCount(0);
    await app.getByRole('button', { name: 'Save work hours' }).tap();
    await expect(app.getByRole('alert')).toHaveText('Choose your work pattern.');
    await shoot(page, `1-pattern-unanswered-${scheme}`);
    // The same each week: its days come after the Pattern.
    await pickChoice(page, 'Pattern', 'Same every week');
    await expect(app.getByText('Which days?')).toBeVisible();
    // A rota: 4 days on, 4 off, from this Monday.
    await pickChoice(page, 'Pattern', 'Repeating rota');
    await app.getByRole('radiogroup', { name: 'How it repeats' }).getByRole('radio', { name: 'Days on and off' }).tap();
    await pickDate(page, 'First day on', isoOf(monday(12, 0)));
    for (const label of ['days on', 'days off'])
      for (let i = 0; i < 4; i++) await app.getByRole('button', { name: `More, ${label}`, exact: true }).tap();
    // Two shifts, each opened as it is added, with no times until they are given.
    const add = app.getByRole('group', { name: 'Add a shift' });
    await add.getByRole('button', { name: 'Day', exact: true }).tap();
    await pickTime(page, 'Starts', '07:00');
    await pickTime(page, 'Ends', '19:00');
    await add.getByRole('button', { name: 'Night', exact: true }).tap();
    await expect(app.getByRole('button', { name: 'Starts Not set' })).toBeVisible();
    await app.getByRole('button', { name: 'Save work hours' }).tap();
    await expect(app.getByRole('alert')).toHaveText('Give each shift a start and an end.');
    await pickTime(page, 'Starts', '19:00');
    await pickTime(page, 'Ends', '07:00');
    const shifts = app.getByRole('group', { name: 'Shifts', exact: true });
    await expect(shifts.getByRole('button', { expanded: true })).toContainText('ends next day');
    // As the mockup: the shift's name in bold, and Remove shift lined up with the fields.
    const openRow = shifts.getByRole('button', { expanded: true });
    expect(
      Number(await openRow.locator('.what').evaluate((e) => getComputedStyle(e).fontWeight)),
    ).toBeGreaterThanOrEqual(600);
    const nameBox = await shifts.getByLabel('Name').boundingBox(),
      removeText = await shifts.getByRole('button', { name: 'Remove shift' }).evaluate((e) => {
        const r = document.createRange();
        r.selectNodeContents(e);
        return r.getBoundingClientRect().left;
      });
    expect(Math.abs(removeText - (nameBox?.x ?? 0))).toBeLessThanOrEqual(1);
    await expect(add.getByRole('button')).toHaveText(['Early', 'Late', 'Other']);
    // Each day on still to choose: nothing chosen for the person.
    const each = app.getByRole('group', { name: 'Each day on, in order' });
    await expect(each.getByRole('radiogroup')).toHaveCount(4);
    await expect(each.getByRole('radio', { checked: true })).toHaveCount(0);
    await targets(page);
    await shoot(page, `2-shift-types-${scheme}`, shifts);
    // Day, Day, Night, Night.
    for (const [n, t] of [
      ['1st', 'Day'],
      ['2nd', 'Day'],
      ['3rd', 'Night'],
      ['4th', 'Night'],
    ] as const)
      await each
        .getByRole('radiogroup', { name: `${n} day on` })
        .getByRole('radio', { name: t })
        .tap();
    await targets(page);
    await shoot(page, `3-each-day-on-${scheme}`, each);
    await expect(app.getByRole('img', { name: 'Your rota: Day, Day, Night, Night, then 4 days off' })).toBeVisible();
    const next = app.locator('.worknext li');
    await expect(next).toHaveCount(14);
    await expect(next.nth(0)).toContainText('Day 07:00–19:00');
    await expect(next.nth(2)).toContainText('Night 19:00–07:00');
    await expect(next.nth(4)).toContainText('Off');
    await expect(next.nth(8)).toContainText('Day 07:00–19:00');
    await shoot(page, `4-preview-names-${scheme}`, next.last());
    await app.getByRole('button', { name: 'Save work hours' }).tap();
    await expect(said(page)).toContainText('Work hours saved');
    await app.getByRole('button', { name: 'Back to Your day' }).tap();
    await expect(app.getByRole('button', { name: 'Work, Rota, 4 on 4 off' })).toBeFocused();
    // Today: the work, with no shift name (nothing new on Today).
    await toTab(page, 'Today');
    await expect(page.locator('ul.timeline > li.row.info', { hasText: /^07:00Start work/ })).toBeVisible();
    await expect(page.locator('ul.timeline')).not.toContainText('Day 07:00');
    // Plan week: each day by its shift's name.
    await app.locator('.topbar').getByRole('button', { name: 'Plan week' }).tap();
    const work = app.locator('section[aria-labelledby="pw-work"]');
    await expect(work.getByRole('button', { name: /^Monday .*, work Day 07:00–19:00$/ })).toBeVisible();
    await expect(work.getByRole('button', { name: /^Wednesday .*, work Night 19:00–07:00$/ })).toBeVisible();
    await expect(work.getByRole('button', { name: /^Friday .*, work Off$/ })).toBeVisible();
    await page.context().close();
  });
}
