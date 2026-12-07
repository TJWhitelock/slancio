// Phase 11a, the visual pass: one plan line and one day strip at the top (no repeated dates), tabs in their area's
// colour, tinted top cards, an empty weight box that says "kg", nothing spilling sideways at double text size, and
// no tick animation when the phone asks for reduced motion.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';

const USER = 'look@example.com';

async function open(browser: Browser, baseURL: string, reduced = false): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: reduced ? 'reduce' : 'no-preference',
  });
  await ctx.addCookies([{ name: 'testuser', value: USER, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('Import a profile');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
    await page.click('text=Import and start');
    await expect
      .poll(async () =>
        ((await (await page.request.get('/__db')).json()) as { user: string; name: string }[]).some(
          (r) => r.user === USER && r.name === 'cfg',
        ),
      )
      .toBe(true);
  }
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}
const tab = (p: Page, name: string): Promise<void> => p.click(`#tabs button:has-text("${name}")`);
/** Opens today's workout on Train, whether or not an earlier test already started it. */
async function startWorkout(p: Page): Promise<void> {
  await tab(p, 'Train');
  const start = p.getByRole('button', { name: 'Start workout' }),
    chip = p.locator('.chips button'),
    going = p.getByRole('button', { name: 'Set 1 done' });
  await expect(start.or(chip).or(going).first()).toBeVisible();
  if (await going.first().isVisible()) return;
  if (await start.isVisible()) await start.click();
  else await chip.first().click();
  await expect(going.first()).toBeVisible();
}

test('the top shows the plan once and the day once', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await tab(page, 'Today');
  // The plan: words and one thin line, not a dash per week.
  await expect(page.locator('#top .planbar')).toBeVisible();
  await expect(page.locator('#top .strip')).toHaveCount(0);
  // The day: the strip only. No second date line under it, and no date above the greeting.
  await expect(page.locator('.daynav .dayb[aria-current="date"]')).toBeVisible();
  await expect(page.locator('.daynav .dline')).toHaveCount(0);
  await expect(page.locator('.todayhero')).not.toContainText('Today ·');
  await expect(page.getByRole('button', { name: 'Back to today' })).toHaveCount(0);
  // Week arrows sit at the ends of the strip; away from today, a way back appears.
  await page.locator('.daynav').getByRole('button', { name: 'Next week' }).click();
  const back = page.getByRole('button', { name: 'Back to today' });
  await expect(back).toBeVisible();
  // A button, not a text link: it has an edge.
  expect(await back.evaluate((el) => getComputedStyle(el).borderTopWidth)).not.toBe('0px');
  await back.click();
  await expect(page.locator('.daynav .dayb.tdy')).toHaveAttribute('aria-current', 'date');
  await expect(back).toHaveCount(0);
  await page.context().close();
});

test('each tab and top card takes its area colour', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  const varOf = (name: string): Promise<string> =>
    page.evaluate((n) => {
      const el = document.createElement('i');
      el.style.color = `var(--${n})`;
      document.body.append(el);
      const c = getComputedStyle(el).color;
      el.remove();
      return c;
    }, name);
  const card = await varOf('card');
  for (const [name, area] of [
    ['Today', 'plan'],
    ['Study', 'study'],
    ['Train', 'train'],
    ['Eat', 'eat'],
  ] as const) {
    await tab(page, name);
    const icon = page.locator('#tabs button[aria-current="page"] svg');
    await expect(icon, name).toHaveCSS('color', await varOf(area));
    // One tinted card, and it is the first card on the screen.
    const tinted = await page.evaluate((plain) => {
      const cards = [...document.querySelectorAll('#app .card')].filter((c) => !c.closest('.card:not(:scope) .card'));
      return cards.map((c) => getComputedStyle(c).backgroundColor !== plain);
    }, card);
    expect(tinted.filter(Boolean).length, `${name}: one tinted card`).toBe(1);
    expect(tinted[0], `${name}: the top card is the tinted one`).toBe(true);
  }
  // Progress stays neutral.
  await tab(page, 'Progress');
  const anyTint = await page.evaluate(
    (plain) => [...document.querySelectorAll('#app .card')].some((c) => getComputedStyle(c).backgroundColor !== plain),
    card,
  );
  expect(anyTint, 'Progress has no tinted card').toBe(false);
  await page.context().close();
});

test('an empty weight box says kg', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await startWorkout(page);
  await expect(page.getByLabel(/set 1 weight in kg/).first()).toHaveAttribute('placeholder', 'kg');
  await page.context().close();
});

test('nothing spills sideways at double text size', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  for (const name of ['Today', 'Study', 'Train', 'Eat', 'Progress']) {
    await tab(page, name);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await page.waitForTimeout(100);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, `${name} at 200%`).toBeLessThanOrEqual(1);
    // Day names stay inside their own day in the strip.
    const spill = await page.evaluate(() =>
      [...document.querySelectorAll('.daynav .dayb')].some((b) => {
        const l = b.querySelector('.dl')?.getBoundingClientRect(),
          r = b.getBoundingClientRect();
        return !!l && (l.left < r.left - 0.5 || l.right > r.right + 0.5);
      }),
    );
    expect(spill, `${name}: day names fit at 200%`).toBe(false);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '';
    });
  }
  await page.context().close();
});

test('ticks do not animate when the phone asks for reduced motion', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, true);
  await startWorkout(page);
  const set = page.getByRole('button', { name: 'Set 1 done' }).first();
  // The pop class itself does nothing when the phone asks for reduced motion.
  expect(
    await set.evaluate((el) => {
      el.classList.add('pop');
      const a = getComputedStyle(el).animationName;
      el.classList.remove('pop');
      return a;
    }),
  ).toBe('none');
  await page.context().close();
});

test('ticks pop when motion is allowed', async ({ browser, baseURL }) => {
  // The other half of the reduced-motion check, so a missing animation can't pass it by accident.
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await startWorkout(page);
  const set = page.getByRole('button', { name: 'Set 1 done' }).first();
  if ((await set.getAttribute('aria-pressed')) === 'true') await set.click();
  // Watch the button's classes, so a short pop can't be missed however slow the machine is.
  await set.evaluate((el) => {
    const w = window as unknown as { popped?: boolean };
    w.popped = false;
    new MutationObserver(() => {
      if (el.classList.contains('pop')) w.popped = true;
    }).observe(el, { attributes: true, attributeFilter: ['class'] });
  });
  await set.click();
  await expect(set).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.evaluate(() => (window as unknown as { popped?: boolean }).popped)).toBe(true);
  expect(
    await set.evaluate((el) => {
      el.classList.add('pop');
      return getComputedStyle(el).animationName;
    }),
  ).toBe('pop');
  await set.click();
  await page.context().close();
});
