// Batch F, body measurements (28 Dec; the e2e review's item 23, mockup "body-mocks", Recommended): an unticked choice
// in set-up; the measurement sheet with its drawing (Female or Male from Sex, both when Sex is missing) and five rows;
// the Body log's five columns and no Photos; Progress with no ratio; Settings › What you track. Each test has its own
// made-up user; the clock is pinned (a Monday, 09:00).
import { type Browser, expect, type Page, test } from '@playwright/test';
import { fixtureLogs, fixturePlan, seed } from './fixture.ts';
import { firstRun, openSettings, setupFlow, toTrends } from './shell.ts';

const AT = new Date('2026-12-28T09:00:00');
const SHOTS = 'test-results/bodyf';

async function open(
  browser: Browser,
  baseURL: string | undefined,
  user: string,
  docs: string | null,
  o: { width?: number; scheme?: 'dark' | 'light' } = {},
): Promise<Page> {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({
    viewport: { width: o.width ?? 390, height: 844 },
    colorScheme: o.scheme ?? 'dark',
  });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(AT);
  if (docs) await seed(page, docs);
  await page.goto('/');
  return page;
}
/** The test plan, with Sex as given (or none) and measurements on. */
const plan = (sex: 'female' | 'male' | null): string =>
  fixturePlan(AT, (c) => {
    if (sex) c.settings.sex = sex;
    else delete c.settings.sex;
  });
/** A picture of the screen; `full`, the whole page, or a sheet at its whole height (the phone made tall enough, then
 *  back), once nothing is moving. */
const shot = async (page: Page, name: string, full = false): Promise<void> => {
  const vp = page.viewportSize();
  const tall = full && (await page.locator('#sheet').count()) > 0;
  if (tall && vp) await page.setViewportSize({ width: vp.width, height: 1700 });
  // Once sheets and pages have finished moving.
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: full && !tall });
  if (tall && vp) await page.setViewportSize(vp);
};

test('set-up: Body measurements beside the targets, never ticked to start; ticked, it is on in What you track', async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL, 'bodyfsetup@example.com', null);
  await firstRun(page, { areas: ['Nutrition'], quick: true, flow: 'stay' });
  await setupFlow(page, {
    on: {
      'food-targets': async (p) => {
        await p.getByLabel('Height (cm)').fill('170');
        await p.getByLabel('Weight (kg)').fill('70');
        await p.getByRole('radiogroup', { name: 'Day to day' }).getByRole('radio', { name: 'On my feet' }).click();
        const ask = p.getByRole('radiogroup', { name: 'Exercise sessions a week' });
        if (await ask.isVisible()) await ask.getByRole('radio', { name: '1–2', exact: true }).click();
        await p.getByRole('radiogroup', { name: 'Your weight' }).getByRole('radio', { name: 'Keep steady' }).click();
        const box = p.getByRole('checkbox', { name: 'Body measurements' });
        await expect(box).toHaveAttribute('aria-checked', 'false');
        await expect(box).toHaveAccessibleDescription('Waist, hips, chest, upper arm and thigh, every 4 weeks');
        await box.scrollIntoViewIfNeeded();
        await shot(p, 'setup-choice');
        // A second tap takes it off again; then on.
        await box.click();
        await expect(box).toHaveAttribute('aria-checked', 'true');
        await box.click();
        await expect(box).toHaveAttribute('aria-checked', 'false');
        await box.click();
        expect((await box.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      },
    },
  });
  await expect(page.locator('#tabs')).toBeVisible();
  await openSettings(page);
  await page.getByRole('button', { name: /^What you track/ }).click();
  await expect(page.getByRole('switch', { name: 'Body measurements' })).toHaveAttribute('aria-checked', 'true');
  await page.context().close();
});

test('the measurement sheet: the Female drawing from Sex, a toggle that changes only the drawing, five rows saved', async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL, 'bodyfsheet@example.com', plan('female'));
  await page.goto('/#you/body');
  await expect(page.getByRole('heading', { name: 'Photos' })).toHaveCount(0);
  await page.getByRole('button', { name: /^Add measurements/ }).click();
  const sheet = page.locator('#sheet');
  const pick = sheet.getByRole('radiogroup', { name: 'Drawing' });
  await expect(pick.getByRole('radio', { name: 'Female', exact: true })).toHaveAttribute('aria-checked', 'true');
  const fig = sheet.getByRole('img', { name: /^Female figure, front view/ });
  await expect(fig).toHaveAccessibleName(
    'Female figure, front view, showing where to measure: 1 waist, 2 hips, 3 chest, 4 upper arm and 5 thigh',
  );
  await shot(page, 'sheet-female', true);
  const rows = await sheet.locator('.msites').innerText();
  await pick.getByRole('radio', { name: 'Male', exact: true }).click();
  await expect(sheet.getByRole('img', { name: /^Male figure/ })).toBeVisible();
  await expect(sheet.getByRole('img', { name: /^Female figure/ })).toHaveCount(0);
  expect(await sheet.locator('.msites').innerText()).toBe(rows);
  // The toggle only changes the drawing: Sex stays as it was.
  for (const [name, v] of [
    ['Waist in cm', '80'],
    ['Hips in cm', '100.5'],
    ['Chest in cm', '93.5'],
    ['Upper arm in cm', '29'],
    ['Thigh in cm', '56.5'],
  ] as const) {
    const box = sheet.getByLabel(name);
    expect((await box.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await box.fill(v);
  }
  await expect(sheet.getByLabel('Waist in cm')).toHaveAccessibleDescription(
    'Midway between your lowest rib and the top of your hip bone, after breathing out.',
  );
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  const table = page.locator('#app .scroll[aria-labelledby="blm-h"]');
  await expect(table).toContainText('80');
  await expect(table).toContainText('56.5');
  await expect(page.getByRole('button', { name: /^Change measurements/ }).first()).toBeVisible();
  // Opened again it starts from what was saved; Female again, from Sex.
  await page
    .getByRole('button', { name: /^Change measurements/ })
    .first()
    .click();
  await expect(sheet.getByLabel('Chest in cm')).toHaveValue('93.5');
  await expect(pick.getByRole('radio', { name: 'Female', exact: true })).toHaveAttribute('aria-checked', 'true');
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet).toHaveCount(0);
  await shot(page, 'body-log', true);
  // A minus over a saved value is refused, naming the box; nothing is lost.
  await page
    .getByRole('button', { name: /^Change measurements/ })
    .first()
    .click();
  await sheet.getByLabel('Waist in cm').fill('-5');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByRole('alert')).toHaveText('Check your waist');
  await expect(sheet.getByLabel('Waist in cm')).toHaveAttribute('aria-invalid', 'true');
  await expect(sheet.getByLabel('Waist in cm')).toBeFocused();
  // Changed, it offers Undo.
  await sheet.getByLabel('Waist in cm').fill('79.5');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#toast')).toContainText('Measurements changed');
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await expect(table).toContainText('80');
  // Removing a day's measurements, from its row's date, has Undo too.
  await table.getByRole('button', { name: /^Change measurements for/ }).click();
  await sheet.getByRole('button', { name: 'Remove these measurements' }).click();
  await expect(page.locator('#toast')).toContainText('Measurements removed');
  await expect(table).toHaveCount(0);
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await expect(table).toContainText('93.5');
  // The table's box takes focus, to scroll from the keyboard, with its ring.
  await page
    .getByRole('button', { name: /^Change measurements/ })
    .first()
    .focus();
  await page.keyboard.press('Tab');
  await expect(table).toBeFocused();
  expect(await table.evaluate((e) => getComputedStyle(e).outlineStyle)).toBe('solid');
  await page.context().close();
});

test('inches: what is typed is saved as cm, and boxes left as they were keep their cm (28 stays 28)', async ({
  browser,
  baseURL,
}) => {
  const docs = JSON.parse(
    fixturePlan(AT, (c) => {
      c.settings.sex = 'female';
      c.settings.units = { w: 'kg', h: 'cm', d: 'km', m: 'in' };
    }),
  ) as { docs: Record<string, unknown> };
  docs.docs.body = { t: 1, data: { meas: [{ d: '2026-12-28', arm: 28, thigh: 56 }], bloods: [], checks: {} } };
  const page = await open(browser, baseURL, 'bodyfinch@example.com', JSON.stringify(docs));
  await page.goto('/#you/body');
  await page
    .getByRole('button', { name: /^Change measurements/ })
    .first()
    .click();
  const sheet = page.locator('#sheet');
  // 28 cm and 56 cm show as 11 and 22 in; only the waist is typed.
  await expect(sheet.getByLabel('Upper arm in inches')).toHaveValue('11');
  await expect(sheet.getByLabel('Thigh in inches')).toHaveValue('22');
  await sheet.getByLabel('Waist in inches').fill('32');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText('In inches.')).toBeVisible();
  // Kept in cm: 32 in is 81.3 cm; the arm and thigh as they were.
  const saved = () =>
    page.evaluate(async () => {
      const r = await fetch('/api/docs', { headers: { Accept: 'application/json' } });
      const j = (await r.json()) as {
        docs: { body?: { data: { meas: { waist: number; arm: number; thigh: number }[] } } };
      };
      return j.docs.body?.data.meas.map((m) => [m.waist, m.arm, m.thigh]) ?? null;
    });
  await expect.poll(saved, { timeout: 15000 }).toEqual([[81.3, 28, 56]]);
  await page.context().close();
});

test('the Body log at 320 px: the five columns inside the card, each date on one line and its sheet one tap away', async ({
  browser,
  baseURL,
}) => {
  const docs = JSON.parse(plan('female')) as { docs: Record<string, unknown> };
  docs.docs.body = {
    t: 1,
    data: {
      meas: [
        { d: '2026-11-30', waist: 101.5, hips: 120.5, chest: 110.5, arm: 39.5, thigh: 70.5 },
        { d: '2026-12-28', waist: 100.5, hips: 119.5, chest: 109.5, arm: 38.5, thigh: 69.5 },
      ],
      bloods: [],
      checks: {},
    },
  };
  const page = await open(browser, baseURL, 'bodyfnarrow@example.com', JSON.stringify(docs), { width: 320 });
  await page.goto('/#you/body');
  const region = page.locator('#app .scroll[aria-labelledby="blm-h"]');
  // Once the page has slid in.
  await expect.poll(() => page.locator('#app').evaluate((e) => Math.round(e.getBoundingClientRect().left))).toBe(0);
  const box = await region.evaluate((e) => {
    const card = e.closest('.surf')?.getBoundingClientRect(),
      r = e.getBoundingClientRect();
    return {
      inCard: !!card && r.left >= card.left - 0.5 && r.right <= card.right + 0.5,
      cardOn: !!card && card.right <= 320.5,
      // Wider than its box only by scrolling inside it.
      fitsOrScrolls: e.scrollWidth <= e.clientWidth + 0.5 || getComputedStyle(e).overflowX === 'auto',
      // Each date's words on one line (its text's line boxes), not "28 / Dec".
      dates: [...e.querySelectorAll('.mdate')].map((d) => {
        const rg = document.createRange();
        rg.selectNodeContents(d);
        return new Set([...rg.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top))).size === 1;
      }),
    };
  });
  expect(box).toEqual({ inCard: true, cardOn: true, fitsOrScrolls: true, dates: [true, true] });
  const date = region.getByRole('button', { name: /^Change measurements for .*30 Nov/ });
  expect((await date.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await date.click();
  await expect(page.locator('#sheet').getByLabel('Waist in cm')).toHaveValue('101.5');
  await shot(page, 'body-log-320', false);
  await page.context().close();
});

test('the measurement sheet: the Male drawing from Sex, and nothing picked with both drawings when Sex is missing', async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL, 'bodyfmale@example.com', plan('male'));
  await page.goto('/#you/body');
  await page.getByRole('button', { name: /^Add measurements/ }).click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('radio', { name: 'Male', exact: true })).toHaveAttribute('aria-checked', 'true');
  await expect(sheet.getByRole('img', { name: /^Male figure/ })).toBeVisible();
  await shot(page, 'sheet-male', true);
  await page.context().close();
  const none = await open(browser, baseURL, 'bodyfnosex@example.com', plan(null), { width: 320 });
  await none.goto('/#you/body');
  await none.getByRole('button', { name: /^Add measurements/ }).click();
  const s2 = none.locator('#sheet');
  await expect(s2.locator('[role="radio"][aria-checked="true"]')).toHaveCount(0);
  await expect(s2.getByRole('img', { name: /^Female figure/ })).toBeVisible();
  await expect(s2.getByRole('img', { name: /^Male figure/ })).toBeVisible();
  // Both drawings fit side by side at 320 px.
  const w = await s2.locator('.measfig').evaluate((e) => e.scrollWidth <= e.clientWidth);
  expect(w).toBe(true);
  await none.setViewportSize({ width: 390, height: 844 });
  await shot(none, 'sheet-no-sex', true);
  await none.context().close();
});

test('320 px with 200% text, and light mode: the sheet’s rows and boxes fit, the drawing in the page’s colours', async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL, 'bodyfbig@example.com', plan('female'), { width: 320, scheme: 'light' });
  await page.goto('/#you/body');
  // The phone's text at 200%; the page under the sheet held to the screen (its own words are a test of their own).
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
    const a = document.getElementById('app');
    if (a) a.style.overflowX = 'clip';
  });
  await page.getByRole('button', { name: /^Add measurements/ }).click();
  const sheet = page.locator('#sheet');
  const over = await sheet
    .locator('.msite')
    .evaluateAll(
      (rows) => rows.filter((r) => r.scrollWidth > r.clientWidth + 1 || r.getBoundingClientRect().right > 321).length,
    );
  expect(over).toBe(0);
  // Nothing in the sheet scrolls sideways; Female and Male each on one line.
  expect(await sheet.locator('.spage').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  for (const n of ['Female', 'Male']) {
    const r = sheet.getByRole('radio', { name: n, exact: true });
    expect(await r.evaluate((e) => e.getClientRects().length && e.scrollHeight <= e.clientHeight + 1)).toBeTruthy();
    expect((await r.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({ path: `${SHOTS}/sheet-320-200-light.png`, fullPage: true });
  for (const name of ['Waist in cm', 'Thigh in cm']) {
    const b = await sheet.getByLabel(name).boundingBox();
    expect(b?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect((b?.x ?? 0) + (b?.width ?? 0)).toBeLessThanOrEqual(320);
  }
  // The tape lines and the outline are the page's accent and second ink, in light and in dark.
  const colours = () =>
    sheet.locator('.measfig').evaluate((box) => {
      const probe = document.createElement('span');
      box.append(probe);
      const as = (v: string): string => {
        probe.style.color = v;
        return getComputedStyle(probe).color;
      };
      const r = {
        tape: getComputedStyle(box.querySelector('.mfig-tape') as Element).stroke,
        accent: as('var(--accent)'),
        line: getComputedStyle(box.querySelector('.mfig-line') as Element).stroke,
        ink: as('var(--ink2)'),
      };
      probe.remove();
      return r;
    });
  const light = await colours();
  expect(light.tape).toBe(light.accent);
  expect(light.line).toBe(light.ink);
  // Another palette (dark, or a colour of your own, sets these on the page): the drawing follows it.
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--accent', '#7fa2f5');
    document.documentElement.style.setProperty('--ink2', '#b3aebd');
  });
  const other = await colours();
  expect(other).toMatchObject({ tape: 'rgb(127, 162, 245)', line: 'rgb(179, 174, 189)' });
  expect(other.tape).toBe(other.accent);
  await page.context().close();
});

test('Progress: the measurements with no ratio; Settings › What you track says Body measurements', async ({
  browser,
  baseURL,
}) => {
  const docs = JSON.parse(fixtureLogs('2026-12-28')) as { docs: { body: { data: { meas: object[] } } } };
  docs.docs.body.data.meas = [
    { d: '2026-11-30', waist: 81, hips: 101, chest: 94, arm: 29, thigh: 57 },
    { d: '2026-12-27', waist: 80, hips: 100.5, chest: 93.5, arm: 29, thigh: 56.5 },
  ];
  const page = await open(browser, baseURL, 'bodyftrends@example.com', JSON.stringify(docs));
  await toTrends(page);
  const sec = page.getByRole('heading', { name: 'Measurements', level: 2 });
  await expect(sec).toBeVisible();
  await expect(page.locator('#app')).not.toContainText(/ratio/i);
  const table = page.locator('#app .scroll[aria-labelledby="wh-h"]');
  for (const n of ['Waist', 'Hips', 'Chest', 'Thigh']) await expect(table).toContainText(n);
  await sec.scrollIntoViewIfNeeded();
  await shot(page, 'progress-no-ratio', true);
  await openSettings(page);
  await page.getByRole('button', { name: /^What you track/ }).click();
  const sw = page.getByRole('switch', { name: 'Body measurements' });
  await expect(sw).toHaveAccessibleDescription('Waist, hips, chest, upper arm and thigh, every 4 weeks');
  await expect(page.locator('#app')).not.toContainText(/photo/i);
  await shot(page, 'settings-track');
  await page.context().close();
});
