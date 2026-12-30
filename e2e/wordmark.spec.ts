// The name beside the icon (Tom, 30 Dec: the first page showed only the S icon, so the app's name wasn't on it). On
// Welcome and the two screens before an account loads: the icon, then "Slancio" as real text on the same line, centred
// on the icon. The icon is decorative; the text is the name. Each test signs in as its own made-up person.
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { who } from './fixture.ts';

async function phone(browser: Browser, baseURL: string, user: string, w = 390, h = 844): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  return ctx.newPage();
}

/** The wordmark: one line, the icon first and decorative, the name as text, centred on the icon, nothing overlapping. */
async function wordmark(page: Page, where: Locator): Promise<void> {
  const mark = where.locator('.wordmark');
  await expect(mark).toHaveCount(1);
  await expect(mark.getByText('Slancio', { exact: true })).toBeVisible();
  // The icon is drawn, not read: the name is said once, by the text.
  await expect(mark.locator('svg')).toHaveAttribute('aria-hidden', 'true');
  await expect(where.getByRole('img', { name: 'Slancio' })).toHaveCount(0);
  const got = await mark.evaluate((el) => {
    const svg = el.querySelector('svg')?.getBoundingClientRect(),
      text = el.querySelector('.wmtext') as HTMLElement | null,
      t = text?.getBoundingClientRect(),
      lh = text ? Number.parseFloat(getComputedStyle(text).lineHeight) : 0;
    return svg && t && text
      ? {
          gap: t.left - svg.right,
          centre: Math.abs(t.top + t.height / 2 - (svg.top + svg.height / 2)),
          lines: Math.round(t.height / lh),
          fits: t.right <= document.documentElement.clientWidth,
        }
      : null;
  });
  expect(got).not.toBeNull();
  expect(got?.gap).toBeGreaterThan(0);
  expect(got?.centre).toBeLessThanOrEqual(2);
  expect(got?.lines).toBe(1);
  expect(got?.fits).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
    0,
  );
}

test('Welcome: the icon and "Slancio" beside it, then the headline as it was', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'wordmarka@example.com');
  await page.goto('/');
  const head = page.locator('.welcome3 .whead');
  await expect(head.getByRole('heading', { name: 'Your whole day, on one plan' })).toBeVisible();
  await wordmark(page, head);
  // About the headline's weight, a step smaller.
  const [mark, h1] = await Promise.all(
    ['.wmtext', 'h1'].map((s) =>
      head.locator(s).evaluate((el) => {
        const c = getComputedStyle(el);
        return { size: Number.parseFloat(c.fontSize), weight: c.fontWeight };
      }),
    ),
  );
  expect(mark?.weight).toBe(h1?.weight);
  expect(mark?.size).toBeLessThan(h1?.size ?? 0);
  await page.context().close();
});

test('320 px with text at 200%: the wordmark stays on one line, with nothing overlapping', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'wordmarkb@example.com', 320, 640);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Your whole day, on one plan' })).toBeVisible();
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--fs', '1.35');
    document.documentElement.style.fontSize = '200%';
  });
  await wordmark(page, page.locator('.welcome3 .whead'));
  await page.context().close();
});

test('before the account loads, and when it can’t be reached: the name beside the icon too', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'wordmarkc@example.com');
  let release: () => void = () => {};
  const answered = new Promise<void>((res) => (release = res));
  await page.route('**/api/docs', async (r) => {
    await answered;
    await r.abort();
  });
  await page.goto('/');
  const boot = page.locator('main.boot');
  await expect(boot.getByText('Loading your account')).toBeVisible();
  await wordmark(page, boot);
  release();
  await expect(boot.getByRole('heading', { name: "Can't reach your account yet" })).toBeVisible({ timeout: 15000 });
  await wordmark(page, boot);
  await page.context().close();
});
