// Tom's review, 28 Dec (items 7 and 13): a chip tapped on a phone keeps no focus ring (Row on the Cardio page, a
// habit's How long), while the keyboard's focus is always shown. A tap marks the page as used by touch or mouse until
// the next key. Made-up people only.
import { expect, test } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';

test('a chip tapped keeps no ring; the keyboard’s ring stays', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: 'chipring@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await seed(page, fixturePlan());
  await page.goto('/#more/habits');
  await page.getByRole('button', { name: '+ Add a habit' }).click();
  await page.locator('#sheet').getByRole('button', { name: 'Stretch', exact: true }).click();
  const chip = page.locator('#sheet .chips button').first();
  await expect(chip).toBeVisible();
  const ring = () => chip.evaluate((e) => getComputedStyle(e).outlineStyle);
  // The keyboard: a ring.
  await page.keyboard.press('Tab');
  await chip.focus();
  expect(await chip.evaluate((e) => e.matches(':focus-visible'))).toBe(true);
  expect(await ring()).toBe('solid');
  // A tap: the page is marked as touched, and a chip focused from then on shows no ring (some phones show
  // :focus-visible after a tap).
  await page.locator('#sheet-title').tap({ timeout: 10_000 });
  await expect(page.locator('html')).toHaveAttribute('data-ptr', '1');
  await chip.focus();
  expect(await ring()).toBe('none');
  // The next key: the ring again.
  await page.keyboard.press('Shift');
  await expect(page.locator('html')).not.toHaveAttribute('data-ptr', '1');
  expect(await ring()).toBe('solid');
  await ctx.close();
});
