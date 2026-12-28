// The follow-ups (14 Dec), for areas switched on after the first run: after an area's set-up, its message offers the next area as a button of its own,
// beside Undo, each at least 44px, on a 390px and a 320px phone; the button goes there and the focus goes to that
// page's title. Made-up people only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { who } from './fixture.ts';
import { firstRun, switchOn, tabSetup } from './shell.ts';

async function phone(browser: Browser, baseURL: string, user: string, width: number): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height: 760 } });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}

for (const [width, user] of [
  [390, 'nextarea@example.com'],
  [320, 'nextnarrow@example.com'],
] as const) {
  test(`after a set-up, the next area is one tap away (${width}px)`, async ({ browser, baseURL }) => {
    if (!baseURL) throw new Error('no baseURL');
    const page = await phone(browser, baseURL, user, width);
    // A first run's areas are set up in its flow (15 Dec); areas switched on later get a card each, and Today's line.
    await firstRun(page, { areas: ['Your week'] });
    await switchOn(page, ['Exercise', 'Study']);
    await page.getByRole('button', { name: 'Set up Exercise' }).click();
    // Exercise: set-up's own pages on the tab (Your week, D9).
    await tabSetup(page);
    const toast = page.locator('#toast');
    await expect(toast).toContainText('Exercise is set up');
    // Still on Exercise: what was just made shows.
    await expect(page).toHaveURL(/#exercise/);
    const next = toast.getByRole('button', { name: 'Set up Study' }),
      undo = toast.getByRole('button', { name: 'Undo' });
    for (const b of [next, undo]) {
      const box = await b.boundingBox();
      if (!box) throw new Error('no button');
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    // From the keyboard: the next area opens and the focus goes to its title, not lost with the message.
    await next.focus();
    await page.keyboard.press('Enter');
    await expect(toast).not.toContainText('Exercise is set up');
    await expect(page.getByRole('heading', { level: 1, name: 'Study' })).toBeFocused();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(toast).toContainText('All set up');
    await expect(toast.getByRole('button')).toHaveCount(1);
    await page.context().close();
  });
}
