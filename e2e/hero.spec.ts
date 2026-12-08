// Phase 13, Today properly: a compact top card that says what is still open late in the day, the exam line, a single
// count, a neutral ring at zero, and "Start here" on day one.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { pickDate } from './pick.ts';

/** Monday of this week at a given time. */
function monday(h: number, m: number): Date {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7), h, m);
}

async function open(browser: Browser, baseURL: string, user: string, at?: [number, number]): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  // Always a Monday (this week's), so the test plan's day is the same whatever day the tests run: on Mondays it has the
  // 12:00 reading block, gym at 18:00 and study at 19:30.
  if (at) await page.clock.setFixedTime(monday(at[0], at[1]));
  await page.goto('/');
  const welcome = page.getByText('Import a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
    await page.click('text=Import and start');
  }
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}

test('day one starts with "Start here" and the getting-started list, until the first tick', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'dayone@example.com', [12, 15]);
  const hero = page.locator('.todayhero');
  await expect(hero.getByRole('heading', { name: 'Start here' })).toBeVisible();
  await expect(hero.getByText('Tick something on your schedule')).toBeVisible();
  // Tick the first thing on the timeline; the greeting and the day take over.
  await page.locator('ul.timeline li.row:not(.done) > button.rowbtn[aria-pressed]').first().click();
  await expect(hero.getByRole('heading', { name: /^Good (morning|afternoon|evening)$/ })).toBeVisible();
  await expect(hero.getByText('Tick something on your schedule')).toHaveCount(0);
  await page.context().close();
});

test('late in the day, the top card says what is still open, one thing at a time, with a way to deal with it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'late@example.com', [12, 15]);
  await page.locator('ul.timeline li.row:not(.done) > button.rowbtn[aria-pressed]').first().click(); // past day one
  // An exam date, so the top card has its fullest set of lines.
  await page.click('#top button[aria-label="Settings"]');
  await page.getByRole('button', { name: /^Targets and dates/ }).click();
  const exam = new Date(monday(12, 0).getTime() + 40 * 864e5);
  await pickDate(
    page,
    'Exam date',
    `${exam.getFullYear()}-${String(exam.getMonth() + 1).padStart(2, '0')}-${String(exam.getDate()).padStart(2, '0')}`,
  );
  await page.clock.setFixedTime(monday(23, 0));
  await page.reload();
  await page.click('#tabs button:has-text("Today")');
  const hero = page.locator('.todayhero');
  await expect(hero).toContainText('Still open');
  await expect(hero.locator('.stillopen > b')).toHaveText('Fixtureblock Reading');
  await expect(hero.locator('.stillopen')).toContainText('Also: Gym session, Study');
  await expect(hero.locator('.examline')).toContainText(/in \d+ days/);
  await expect(hero).not.toContainText('Nothing else is timed today');
  // It fits in under half the screen, with every line showing.
  expect((await hero.boundingBox())?.height ?? 999).toBeLessThan(844 * 0.5);
  // Mark the first as done; the next becomes the subject, with its own button.
  await hero.getByRole('button', { name: 'Mark as done' }).click();
  await expect(hero.locator('.stillopen > b')).toHaveText('Gym session');
  await expect(hero.getByRole('button', { name: 'Start workout' })).toBeVisible();
  await expect(hero.getByRole('button', { name: 'Skip or change' })).toBeVisible();
  await page.context().close();
});

test('what is happening now keeps its place when something earlier is still open', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'nowopen@example.com', [12, 15]);
  await page.locator('ul.timeline li.row:not(.done) > button.rowbtn[aria-pressed]').first().click(); // past day one
  // 18:15 on Monday: the reading block (12:00) is still open, and the gym session (18:00) is happening now.
  await page.clock.setFixedTime(monday(18, 15));
  await page.reload();
  const hero = page.locator('.todayhero');
  await expect(hero.locator('.stillopen')).toContainText('Fixtureblock Reading');
  await expect(hero.locator('.next:not(.stillopen)')).toContainText('Now');
  await expect(hero.locator('.next:not(.stillopen)')).toContainText('Gym session');
  await expect(hero.getByRole('button', { name: 'Start workout' }).last()).toBeVisible();
  await page.context().close();
});

test('day off is at the foot of "Your day", and a day off clears the top card', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'dayoff@example.com', [23, 0]);
  await page.locator('ul.timeline li.row:not(.done) > button.rowbtn[aria-pressed]').first().click(); // past day one
  const day = page.locator('section[aria-labelledby="yd-h"]');
  await day.getByRole('button', { name: 'Day off' }).click();
  await page.locator('#sheet').getByRole('button', { name: 'Sick day' }).click();
  const hero = page.locator('.todayhero');
  await expect(hero).toContainText('Day off: Sick day.');
  await expect(hero).not.toContainText('Still open');
  await page.context().close();
});

test('one count, a neutral ring at zero, and the ring explains itself on tap', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'count@example.com', [12, 15]);
  await page.locator('ul.timeline li.row:not(.done) > button.rowbtn[aria-pressed]').first().click(); // past day one
  const hero = page.locator('.todayhero');
  // "Your day" no longer repeats the count.
  await expect(page.locator('section[aria-labelledby="yd-h"] .head')).not.toContainText(/\d+ of \d+ done/);
  // The tracks are neutral: no pale colours before anything is done.
  const trk = hero.locator('.dayring .trk').first();
  const stroke = await trk.evaluate((el) => getComputedStyle(el).stroke);
  const line = await page.evaluate(() => {
    const i = document.createElement('i');
    i.style.color = 'var(--line)';
    document.body.append(i);
    const c = getComputedStyle(i).color;
    i.remove();
    return c;
  });
  expect(stroke).toBe(line);
  // The key is hidden until the ring is tapped.
  const ring = hero.getByRole('button', { name: /^\d+ of \d+ done today$/ });
  await expect(hero.locator('.ringkey')).toHaveCount(0);
  await ring.click();
  await expect(hero.locator('.ringkey')).toBeVisible();
  await expect(ring).toHaveAttribute('aria-expanded', 'true');
  // The key it opens is readable by screen readers, and the button says which part of the page it controls.
  const keyId = await ring.getAttribute('aria-controls');
  expect(keyId).toBeTruthy();
  await expect(page.locator(`#${keyId}`)).not.toHaveAttribute('aria-hidden', 'true');
  // It fits: the top card takes well under half the screen.
  const h = (await hero.boundingBox())?.height ?? 999;
  expect(h).toBeLessThan(844 * 0.5);
  await page.context().close();
});
