// Exercise (batch G; Tom's review, 28 Dec, items 4, 7, 10 and 20; the approved mockup's Recommended frames): "Your
// workouts" opens every split in place; cardio with several activities has a sessions-a-week stepper for each; physio
// entries from the library count towards weekly sets; easy goal-plan sessions can be done as a ride, swim or row.
// Each changed screen at 390 px in dark (screenshots to EG_SHOTS), with no sideways scroll, no button under 44 px and
// no word split. Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { who } from './fixture.ts';
import { aboutYou, DEFAULTS, toPage } from './shell.ts';

const SHOTS = process.env.EG_SHOTS ?? 'test-results/exerciseg';
async function phone(browser: Browser, baseURL: string, user: string, width = 390): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}
/** What breaks the layout rules: sideways scroll, buttons under 44 px or off the screen, a word split over two lines. */
async function problems(page: Page): Promise<string[]> {
  await page.waitForTimeout(250);
  return page.evaluate(() => {
    const out: string[] = [],
      w = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > w + 0.5) out.push('scrolls sideways');
    for (const e of document.querySelectorAll<HTMLElement>(
      '#app button, #app small, #app h1, #app .what, #app p, #sheet button, #sheet small, #sheet .what',
    )) {
      const r = e.getBoundingClientRect();
      if (!r.width || getComputedStyle(e).visibility === 'hidden') continue;
      const name = (e.textContent ?? '').trim().slice(0, 40);
      if (r.left < -0.5 || r.right > w + 0.5) out.push(`${name}: off the screen`);
      if (e.tagName === 'BUTTON' && (r.height < 43.5 || r.width < 43.5)) out.push(`${name}: under 44px`);
      const cs = getComputedStyle(e),
        line = e.clientWidth - Number.parseFloat(cs.paddingLeft) - Number.parseFloat(cs.paddingRight),
        walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      for (let t = walk.nextNode(); t; t = walk.nextNode())
        for (const m of (t.textContent ?? '').matchAll(/\S+/g)) {
          const rg = document.createRange();
          rg.setStart(t, m.index);
          rg.setEnd(t, m.index + m[0].length);
          const rs = [...rg.getClientRects()];
          const wide = rs.reduce((a, x) => a + x.width, 0) > line + 0.5;
          if (!wide && new Set(rs.map((x) => Math.round(x.top))).size > 1) out.push(`${name}: "${m[0]}" split`);
        }
    }
    return [...new Set(out)];
  });
}
async function shoot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  expect(await problems(page), name).toEqual([]);
}

test('“Your workouts”: every other split opens in place with its workouts, what it suits and its skip line', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'egsplits@example.com');
  await aboutYou(page, { areas: ['Exercise'], quick: true, planBy: 'Just the days' });
  await toPage(page, 'ex-lift-week', { 'ex-aim': 'Build muscle' });
  await DEFAULTS['ex-lift-week']?.(page, { 'ex-mins': '75 min' });
  await page.getByRole('button', { name: /^Change workouts/ }).click();
  const sheet = page.locator('#sheet');
  await sheet.getByRole('button', { name: 'See others' }).click();
  const others = sheet.getByRole('group', { name: 'Others' }),
    open = others.getByRole('button', { name: /^See the workouts: / }).first(),
    name = ((await open.getAttribute('aria-label')) ?? '').replace('See the workouts: ', '');
  // Closed to start with: a line on what it suits, no workouts.
  await expect(others.locator('.spitem').first()).toContainText('Suits: ');
  await expect(others.locator('.spfacts')).toHaveCount(0);
  await expect(open).toHaveAttribute('aria-expanded', 'false');
  await open.click();
  // Opened in place, under its row: its workouts and what skipping a day costs.
  const shut = others.getByRole('button', { name: `Hide the workouts: ${name}` });
  await expect(shut).toHaveAttribute('aria-expanded', 'true');
  const facts = others.locator('.spitem').first().locator('.spfacts');
  await expect(facts).toBeVisible();
  await expect(facts.locator('.spwork li').first()).toContainText(':');
  await expect(facts).toContainText('If you skip a day:');
  // Minutes for the 75 chosen, said on its row as the card says them (the workouts as built for it).
  await expect(others.locator('.spitem').first().locator('small').first()).toContainText(/about \d+/);
  await shoot(page, 'your-workouts-open');
  await shut.click();
  await expect(others.locator('.spfacts')).toHaveCount(0);
  // The row still picks it.
  await others.locator('.spitem > .rowb').first().click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('[data-q="split-line"] .what')).toHaveText(`Workouts: ${name}`);
  await page.context().close();
});
