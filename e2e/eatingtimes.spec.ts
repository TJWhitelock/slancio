// Eating times 3 to 6 (owner, 22 Dec 2026; food rework PRs 6–8). Settings › Nutrition's Meals a day is a 3 4 5 6 bar
// with the split written underneath; the day's meal rows follow it on Today and the Nutrition tab, each with its aim,
// the snacks named by the time of day; a change applies from today and the day before keeps its rows; meal reminders
// follow (a dropped snack's is kept but not sent); and "another snack" is one line and a button under Meals a day when a
// meal's aim is bigger than its largest recipe size, as the Recipes list saw it. The clock is pinned (a Wednesday at
// 12:30). Recipes are said to be live, and the search answered, by stand-ins. Made-up people only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fakePush } from './fakepush.ts';
import { fixturePlan, seed, who } from './fixture.ts';
import { closeSettings, goTab, openSettings } from './shell.ts';
import { switchOnAt } from './pick.ts';

/** Wednesday 16 Dec 2026, 12:30. */
const AT = new Date(2026, 11, 16, 12, 30);
const YESTERDAY = '2026-12-15';
type Food = 'mfp' | 'meals';

async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  o: { food: Food; eats?: 3 | 5 | 6; live?: boolean; width?: number; dark?: boolean; push?: boolean },
): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: o.width ?? 390, height: 844 },
    colorScheme: o.dark ? 'dark' : 'light',
  });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(AT);
  if (o.push) await page.addInitScript(fakePush, 'granted');
  if (o.live)
    await page.route('**/api/recipes/status', (r) => r.fulfill({ json: { live: true, import_id: 'made-up' } }));
  await seed(
    page,
    fixturePlan(AT, (c) => {
      c.settings.kcal = 2000;
      c.settings.protein = 120;
      c.settings.track.kcal = true;
      c.settings.track.food = o.food;
      if (o.food === 'mfp') c.settings.macroBy = 'meal';
      if (o.eats) c.settings.eats = o.eats;
    }),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const app = (p: Page) => p.locator('#app');
async function nutrition(page: Page): Promise<void> {
  await openSettings(page);
  await app(page)
    .getByRole('button', { name: /^Nutrition/ })
    .click();
  await expect(app(page).locator('.navbar h1', { hasText: 'Nutrition' })).toBeVisible();
}
const bar = (p: Page) => app(p).getByRole('radiogroup', { name: 'Meals a day' });
/** The meal rows' names on the Nutrition tab (or a day's Nutrition page). */
const mealNames = (p: Page) => app(p).locator('ul.meals li.row.meal .what');
/** Each name as a row starts with it ("Lunch", or "Lunch · not logged yet" with "Tick it's done"). */
const named = (names: string[]): RegExp[] => names.map((n) => new RegExp(`^${n}( · .*)?$`));
/** Every control on the page is 44 px or more each way, and nothing scrolls sideways. */
async function tapsAndWidth(page: Page, root = '#app'): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  const small = await page.evaluate(
    (sel) =>
      [...document.querySelectorAll(`${sel} button, ${sel} [role="radio"], ${sel} [role="switch"]`)]
        .map((b) => ({ t: (b.textContent ?? '').trim().slice(0, 24), r: b.getBoundingClientRect() }))
        .filter(({ r }) => r.width > 0 && r.height > 0 && (r.height < 43.5 || r.width < 43.5))
        .map(({ t, r }) => `${t} ${Math.round(r.width)}x${Math.round(r.height)}`),
    root,
  );
  expect(small, 'small targets').toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
    0,
  );
}
async function shot(page: Page, name: string, full = true): Promise<void> {
  await expect(page.locator('#toast.on')).toHaveCount(0, { timeout: 15_000 });
  // A screen with meal rows: the rows in the middle of the screen, as a phone shows them (no fixed bars over a long
  // page).
  if (!full)
    await page.evaluate(() =>
      document.querySelector('#app .snackoffer, #app ul.meals')?.scrollIntoView({ block: 'center' }),
    );
  await page.waitForTimeout(400);
  await page.screenshot({ path: `test-results/eating-times-${name}.png`, fullPage: full });
}

test('Track macros: 5 a day from Settings › Nutrition; Today and the Nutrition tab follow, each row its share', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'eatsa@example.com', { food: 'mfp' });
  await nutrition(page);
  await expect(bar(page).getByRole('radio')).toHaveText(['3', '4', '5', '6']);
  await expect(bar(page).getByRole('radio', { name: '4 times' })).toHaveAttribute('aria-checked', 'true');
  await expect(app(page)).toContainText('Breakfast 25%, lunch 30%, dinner 35%, 1 snack of 10%');
  await bar(page).getByRole('radio', { name: '5 times' }).click();
  await expect(bar(page).getByRole('radio', { name: '5 times' })).toHaveAttribute('aria-checked', 'true');
  await expect(app(page)).toContainText('Breakfast 20%, lunch 25%, dinner 30%, 2 snacks of 12.5%');
  await tapsAndWidth(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, '1-settings-5');
  // Kept after a reload.
  await page.reload();
  await expect(bar(page).getByRole('radio', { name: '5 times' })).toHaveAttribute('aria-checked', 'true');

  await closeSettings(page);
  await goTab(page, 'Nutrition');
  await expect(mealNames(page)).toHaveText(named(['Breakfast', 'Morning snack', 'Lunch', 'Afternoon snack', 'Dinner']));
  const meals = app(page).locator('ul.meals li.row.meal');
  await expect(meals.nth(1)).toContainText('Aim 250 kcal · 15 g protein');
  await expect(meals.nth(4)).toContainText('Aim 600 kcal · 36 g protein');
  await expect(app(page)).toContainText('Aims: your day’s targets split 20 : 25 : 30 : 12.5 : 12.5.');
  await tapsAndWidth(page, '#app ul.meals');
  await shot(page, '2-nutrition-5', false);
  // A snack's sheet is titled by its name, with its aim.
  await meals.nth(1).getByRole('button').click();
  const sh = page.locator('#sheet');
  await expect(sh.getByRole('heading', { name: 'Morning snack' })).toBeVisible();
  await expect(sh).toContainText('Aim 250 kcal · 15 g protein');
  await page.keyboard.press('Escape');
  await expect(sh).toHaveCount(0);

  // Today: the same rows in the day's order, nothing else new.
  await goTab(page, 'Today');
  // Today's meal rows are its plan rows, by name.
  const today = app(page).getByRole('button', { name: /^(Breakfast|Lunch|Dinner|\w+ snack|Snack)$/ });
  await expect(today).toHaveText(['Breakfast', 'Morning snack', 'Lunch', 'Afternoon snack', 'Dinner']);
  await shot(page, '3-today-5');
  await page.context().close();
});

test('Tick it’s done at 6, then 4 from today: yesterday keeps its six rows; 3 a day has no Snack', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'eatsb@example.com', { food: 'meals', eats: 6 });
  await goTab(page, 'Nutrition');
  await expect(mealNames(page)).toHaveText(
    named(['Breakfast', 'Morning snack', 'Lunch', 'Afternoon snack', 'Dinner', 'Evening snack']),
  );
  await expect(app(page)).not.toContainText('Aim');
  await shot(page, '4-tick-6', false);
  await nutrition(page);
  await expect(app(page)).toContainText('Breakfast 20%, lunch 25%, dinner 30%, 3 snacks of 8.3%');
  await bar(page).getByRole('radio', { name: '4 times' }).click();
  await closeSettings(page);
  await goTab(page, 'Nutrition');
  await expect(mealNames(page)).toHaveText(named(['Breakfast', 'Lunch', 'Snack', 'Dinner']));
  // The day before keeps the six rows it had.
  await page.goto(`/#diet/day/${YESTERDAY}`);
  await expect(mealNames(page)).toHaveText(
    named(['Breakfast', 'Morning snack', 'Lunch', 'Afternoon snack', 'Dinner', 'Evening snack']),
  );
  await shot(page, '5-yesterday-6', false);
  // 3 a day: no Snack row.
  await page.goto('/');
  await nutrition(page);
  await bar(page).getByRole('radio', { name: '3 times' }).click();
  await expect(app(page)).toContainText('Breakfast 28%, lunch 33%, dinner 39%, no snack');
  await closeSettings(page);
  await goTab(page, 'Nutrition');
  await expect(mealNames(page)).toHaveText(named(['Breakfast', 'Lunch', 'Dinner']));
  await page.context().close();
});

test('another snack: every lunch recipe at its largest size, then one line and a button under Meals a day', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'eatsc@example.com', { food: 'mfp', live: true });
  // The search's answer: two lunch recipes, both at their largest size (520 and 480 kcal) for a 600 kcal lunch.
  const r = (code: string, name: string, kcal: number) => ({
    code,
    name,
    meal: 'lunch',
    minutes: 20,
    overnight: false,
    pct: 200,
    kcal,
    protein: 30,
    reason: 'up:max',
  });
  await page.route('**/api/recipes/search', (x) =>
    x.fulfill({
      json: {
        live: true,
        import_id: 'made-up',
        rows: [r('t-a', 'Made-up lentil bowl', 520), r('t-b', 'Made-up bean wrap', 480)],
        matched: 2,
        left_out: { diet: 0, allergens: 0, caps: 0, filters: 0 },
      },
    }),
  );
  // Nothing before the list has seen it.
  await nutrition(page);
  await expect(app(page)).not.toContainText('largest');
  await closeSettings(page);
  await goTab(page, 'Nutrition');
  await page.locator('#app .topbar').getByRole('button', { name: 'Recipes', exact: true }).click();
  // The Recipes page's own search (the meal's whole list, 25 Dec) is enough: no list need be opened.
  await expect(app(page).locator('#rc-h')).toHaveText('2 lunches · sized for yours');
  await page.goto('/#more/nutrition');
  await expect(app(page).locator('.navbar h1', { hasText: 'Nutrition' })).toBeVisible();
  const offer = app(page).locator('.snackoffer');
  await expect(offer).toHaveText(
    'Lunch: 600 kcal. The largest lunch recipe is 520 kcal. At 5 times a day, lunch is 500 kcal.Eat 5 times a day',
  );
  await offer.scrollIntoViewIfNeeded();
  await tapsAndWidth(page);
  await shot(page, '6-another-snack', false);
  await offer.getByRole('button', { name: 'Eat 5 times a day' }).click();
  await expect(bar(page).getByRole('radio', { name: '5 times' })).toHaveAttribute('aria-checked', 'true');
  await expect(offer).toHaveCount(0);
  await page.context().close();
});

test('another snack looks at the first 50 lunch recipes while the list shows 20 at a time', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'brsnack@example.com', { food: 'mfp', live: true });
  // 45 lunch recipes, all at their largest size: up to 520 kcal in the first 20, 560 kcal at the 31st.
  const r = (i: number) => ({
    code: `t-big-${i}`,
    name: `Made-up wrap ${i + 1}`,
    meal: 'lunch',
    minutes: 20,
    overnight: false,
    pct: 200,
    kcal: i === 30 ? 560 : 400 + (i % 20) * 6,
    protein: 30,
    reason: 'up:max',
  });
  const asked: { offset?: number; limit?: number; seen?: string[] }[] = [];
  await page.route('**/api/recipes/search', (x) => {
    const b = x.request().postDataJSON() as { offset?: number; limit?: number; seen?: string[] };
    asked.push(b);
    const from = b.offset ?? 0,
      n = b.limit ?? (b.offset === undefined ? 50 : 20);
    return x.fulfill({
      json: {
        live: true,
        import_id: 'made-up',
        order: 'made-up 2026-12-14',
        rows: Array.from({ length: Math.max(0, Math.min(n, 45 - from)) }, (_, i) => r(from + i)),
        matched: 45,
        left_out: { diet: 0, allergens: 0, caps: 0, filters: 0 },
      },
    });
  });
  await page.evaluate(() =>
    localStorage.setItem('plantracker:recentrecipes', JSON.stringify({ list: [{ c: 't-big-2', m: 'lunch' }] })),
  );
  await goTab(page, 'Nutrition');
  await page.locator('#app .topbar').getByRole('button', { name: 'Recipes', exact: true }).click();
  // The Recipes page's own page of the meal's list (25 Dec), then Another snack's look at the first 50, with the codes
  // the list was asked with.
  await expect.poll(() => asked.length).toBe(2);
  expect(asked[0]).toMatchObject({ offset: 0, seen: ['t-big-2'] });
  expect(asked[0]).not.toHaveProperty('limit');
  expect(asked[1]).toMatchObject({ offset: 0, limit: 50, seen: ['t-big-2'] });
  // The page is the list: 20 at a time, not asked again.
  await expect(app(page).locator('.rclist > li')).toHaveCount(20);
  await expect(app(page).getByRole('button', { name: 'Show 20 more' })).toBeVisible();
  expect(asked).toHaveLength(2);
  await page.goto('/#more/nutrition');
  await expect(app(page).locator('.navbar h1', { hasText: 'Nutrition' })).toBeVisible();
  await expect(app(page).locator('.snackoffer')).toHaveText(
    'Lunch: 600 kcal. The largest lunch recipe is 560 kcal. At 5 times a day, lunch is 500 kcal.Eat 5 times a day',
  );
  await page.context().close();
});

test('320 px, 200% text, dark: Meals a day, its offer and six rows fit, every control 44 px', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'eatsd@example.com', {
    food: 'mfp',
    eats: 6,
    live: true,
    width: 320,
    dark: true,
  });
  // What the Recipes list saw at 5 a day (lib/largest.ts: it goes with the diet, allergens, recipe switches and eating
  // times): every snack recipe at its largest size, 120 kcal.
  await page.evaluate(() => {
    localStorage.setItem(
      'plantracker:largest',
      JSON.stringify({ snack: { by: 'kcal', v: 120 }, by: JSON.stringify(['vegetarian', [], false, false, false, 5]) }),
    );
  });
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await goTab(page, 'Nutrition');
  await expect(mealNames(page)).toHaveCount(6);
  await tapsAndWidth(page, '#app ul.meals');
  await shot(page, '7-narrow-nutrition-6', false);
  await nutrition(page);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  // At 6 a day: nothing seen at 6, and another snack can't help a snack: no offer.
  await expect(app(page).locator('.snackoffer')).toHaveCount(0);
  await bar(page).getByRole('radio', { name: '5 times' }).click();
  await expect(app(page).locator('.snackoffer')).toContainText('At 6 times a day, each snack is 167 kcal.');
  await app(page).locator('.snackoffer').scrollIntoViewIfNeeded();
  await tapsAndWidth(page);
  await shot(page, '8-narrow-settings', false);
  await page.context().close();
});

test('meal reminders follow: a morning snack’s reminder, kept but not sent at 4, back at 5', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'eatse@example.com', { food: 'meals', eats: 5, push: true });
  // What this phone sends: each PUT's meal times, or "forgotten" for a DELETE.
  const sent: (Record<string, string> | 'forgotten')[] = [];
  page.on('request', (q) => {
    if (!q.url().endsWith('/api/push')) return;
    if (q.method() === 'PUT') sent.push((q.postDataJSON() as { meals: Record<string, string> }).meals);
    if (q.method() === 'DELETE') sent.push('forgotten');
  });
  const notifications = async (): Promise<void> => {
    await openSettings(page);
    await page
      .locator('#app')
      .getByRole('button', { name: /^Notifications$/ })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
    // Notification settings load this phone's state asynchronously: the CI dev container is slower than 5 s here.
    await expect(page.getByText('Checking this phone…')).toHaveCount(0, { timeout: 15000 });
    const main = page.getByRole('switch', { name: 'Notifications on this phone' });
    if ((await main.getAttribute('aria-checked')) !== 'true') await main.click();
  };
  await notifications();
  for (const n of ['Breakfast', 'Morning snack', 'Lunch', 'Afternoon snack', 'Dinner'])
    await expect(page.getByRole('switch', { name: `${n} reminder` })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Evening snack reminder' })).toHaveCount(0);
  // Nothing pre-filled (batch J): its time is picked on the wheels.
  await switchOnAt(page, 'Morning snack reminder', '10:30');
  await expect(page.getByRole('status').filter({ hasText: 'Notifications saved.' })).toBeVisible();
  await expect.poll(() => sent.at(-1)).toEqual({ amsnack: '10:30' });
  await page.getByRole('switch', { name: 'Breakfast reminder' }).scrollIntoViewIfNeeded();
  await shot(page, '9-reminders-5', false);
  // 4 a day: the row goes and the reminder is no longer sent (with nothing else on, the server forgets this phone for
  // now); it is kept on the phone.
  await closeSettings(page);
  await nutrition(page);
  await bar(page).getByRole('radio', { name: '4 times' }).click();
  await expect.poll(() => sent.at(-1)).toBe('forgotten');
  await closeSettings(page);
  await notifications();
  await expect(page.getByRole('switch', { name: 'Morning snack reminder' })).toHaveCount(0);
  await expect(page.getByRole('switch', { name: 'Snack reminder' })).toBeVisible();
  // Back to 5: sent again, at its time.
  await closeSettings(page);
  await nutrition(page);
  await bar(page).getByRole('radio', { name: '5 times' }).click();
  await expect.poll(() => sent.at(-1)).toEqual({ amsnack: '10:30' });
  await closeSettings(page);
  await notifications();
  await expect(page.getByRole('switch', { name: 'Morning snack reminder' })).toHaveAttribute('aria-checked', 'true');
  await page.context().close();
});
