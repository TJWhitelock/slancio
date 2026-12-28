// Today's week strip (owner, 28 Dec): every day button and both week arrows are at least 44px wide and tall, all seven
// days stay on the screen, and nothing scrolls sideways: at 390px, and at 320px with the app's largest type and the
// phone's text at 200%, dark. Where the arrows and seven 44px days can't share one row, the arrows go under the days,
// at its two ends, with "Back to today" between them. Made-up people only.
import { expect, type Page, test } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { lastWeek } from './shell.ts';

const AT = lastWeek(2, 9); // a Wednesday

async function measure(page: Page) {
  return page.evaluate(() => {
    const de = document.documentElement,
      w = de.clientWidth,
      nav = document.querySelector('.daynav') as HTMLElement,
      box = (e: Element) => {
        const r = e.getBoundingClientRect();
        return { w: r.width, h: r.height, l: r.left, r: r.right, t: r.top, b: r.bottom };
      };
    return {
      sideways: de.scrollWidth - w,
      w,
      days: [...nav.querySelectorAll('.days .dayb')].map(box),
      arrows: [...nav.querySelectorAll('.wkarrow')].map(box),
      // The strip never scrolls inside itself either.
      inner: [...nav.querySelectorAll<HTMLElement>('.dayrow, .days')].map((e) => e.scrollWidth - e.clientWidth),
    };
  });
}
function check(m: Awaited<ReturnType<typeof measure>>, tag: string): void {
  expect(m.sideways, `${tag} sideways`).toBeLessThanOrEqual(0);
  expect(m.days, tag).toHaveLength(7);
  expect(m.arrows, tag).toHaveLength(2);
  for (const [i, b] of [...m.days, ...m.arrows].entries()) {
    expect(b.w, `${tag} #${i} width`).toBeGreaterThanOrEqual(44);
    expect(b.h, `${tag} #${i} height`).toBeGreaterThanOrEqual(44);
    expect(b.l, `${tag} #${i} left`).toBeGreaterThanOrEqual(-0.5);
    expect(b.r, `${tag} #${i} right`).toBeLessThanOrEqual(m.w + 0.5);
  }
  for (const x of m.inner) expect(x, `${tag} inner scroll`).toBeLessThanOrEqual(0);
}

for (const [w, h, large, user] of [
  [390, 844, false, 'weekstripa@example.com'],
  [320, 640, true, 'weekstripb@example.com'],
] as const)
  test(`the week strip at ${w}px${large ? ' with 200% text' : ''}: every day and arrow 44px or more, all on the screen`, async ({
    browser,
    baseURL,
  }) => {
    if (!baseURL) throw new Error('no baseURL');
    const ctx = await browser.newContext({
      viewport: { width: w, height: h },
      hasTouch: true,
      isMobile: true,
      colorScheme: 'dark',
      reducedMotion: 'reduce',
    });
    await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
    const page = await ctx.newPage();
    await page.clock.setFixedTime(AT);
    await seed(page, fixturePlan(lastWeek(0, 12)));
    await page.goto('/');
    await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
    if (large)
      await page.evaluate(() => {
        document.documentElement.style.setProperty('--fs', '1.35');
        document.documentElement.style.fontSize = '200%';
      });
    const strip = page.locator('.daynav');
    await expect(strip.locator('.days .dayb')).toHaveCount(7);
    check(await measure(page), `${w} today`);
    // On another day "Back to today" shows too, and everything still fits.
    await strip.getByRole('button', { name: 'Next week' }).click();
    await expect(strip.getByRole('button', { name: 'Back to today' })).toBeVisible();
    check(await measure(page), `${w} next week`);
    await strip.getByRole('button', { name: 'Back to today' }).click();
    await expect(strip.locator('.dayb.tdy')).toHaveAttribute('aria-current', 'true');
    await ctx.close();
  });
