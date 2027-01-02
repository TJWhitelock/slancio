// O5 (30 Dec), in the browser on a touch phone at 390 px, light and dark: a spin class usually on Friday at 18:30,
// moved to Thursday just this week from its sheet, opened from its row on Today ("Move… just this week": today to Sunday; Wednesday, with
// the intervals, shown and not offered; Thursday, the day after them, said and offered). Today and Plan week have it on
// Thursday at 18:30, Friday has none, and its sheet says "Back to Friday", which puts it back. Screenshots go to
// SHOTS. Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { defaultCardio } from '../src/shared/model/cardio.ts';
import { iso, wkStart } from '../src/shared/model/dates.ts';
import { saveCardio } from '../src/shared/model/exerciseplan.ts';
import type { Cfg } from '../src/shared/model/types.ts';
import { fixturePlan, seed, who } from './fixture.ts';
import { toTab } from './shell.ts';

const SHOTS = process.env.O5_SHOTS ?? 'test-results/classmove';

async function phone(browser: Browser, baseURL: string, user: string, at: Date): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.install({ time: at });
  return page;
}
/** A shot in light, then in dark. */
async function shoot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}-light.png` });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}-dark.png` });
  await page.emulateMedia({ colorScheme: 'light' });
}
/** This week's Wednesday at 08:00. */
function wednesday(): Date {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7) + 2, 8, 0);
}
const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};

test('Move… just this week: Friday’s spin class to Thursday, then Back to Friday', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const at = wednesday(),
    mon = wkStart(iso(at));
  const page = await phone(browser, baseURL, 'classmovea@example.com', at);
  await seed(
    page,
    fixturePlan(at, (c) => {
      Object.assign(
        c,
        ok(
          saveCardio(
            c,
            {
              ...defaultCardio(mon),
              own: true,
              acts: ['class', 'run'],
              perWeek: 2,
              fixed: [
                { id: 'c1', day: 5, act: 'class', type: 'easy', cls: 'spin', at: '18:30', mins: 45 },
                { id: 'c2', day: 3, act: 'run', type: 'intervals' },
              ],
            },
            mon,
          ),
        ),
      );
    }),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  const app = page.locator('#app'),
    sheet = page.locator('#sheet'),
    strip = app.locator('.daynav .dayb'),
    rows = app.locator('ul.timeline li.row');
  // Friday on Today's week strip: the class's sheet has Move… just this week.
  await strip.nth(4).click();
  await expect(rows.filter({ hasText: 'Spin class' })).toHaveCount(1);
  await rows.filter({ hasText: 'Spin class' }).locator('button.rowbtn').click();
  const move = sheet.getByRole('button', { name: 'Move… just this week' });
  await expect(move).toBeVisible();
  await expect(sheet).not.toContainText('Back to');
  expect(((await move.boundingBox())?.height ?? 0) >= 44).toBe(true);
  await shoot(page, 'sheet-move');
  // The days: today to Sunday. Wednesday has the intervals: shown, not offered. Thursday is the day after them: said.
  await move.click();
  await expect(sheet.getByRole('heading', { name: 'Just this week, to' })).toBeVisible();
  const days = sheet.locator('.sbody:not([hidden]) button.row');
  await expect(days).toHaveCount(4);
  await expect(days.nth(0)).toContainText('Today');
  // Intervals picked by name keep it (review W11: only "Hard effort", kept as tempo, is named by its activity).
  await expect(days.nth(0)).toContainText('Intervals planned');
  await expect(days.nth(0)).toBeDisabled();
  await expect(days.nth(1)).toContainText('Day after intervals');
  await expect(days.nth(1)).toBeEnabled();
  await expect(days.nth(2)).toContainText(/^Sat/);
  await expect(days.nth(3)).toContainText(/^Sun/);
  for (const r of await days.all()) expect(((await r.boundingBox())?.height ?? 0) >= 44).toBe(true);
  await shoot(page, 'days');
  await days.nth(1).click();
  await expect(page.locator('#toast')).toContainText('Moved to Thursday');
  await expect(sheet).toBeHidden();
  // The message goes (its time run on the test's clock), so the screens below are seen as they are.
  await page.clock.runFor(15_000);
  await expect(page.locator('#toast.on')).toHaveCount(0);
  // Friday: none. Thursday: the class at 18:30, as before.
  await expect(rows.filter({ hasText: 'Spin class' })).toHaveCount(0);
  await strip.nth(3).click();
  const spin = rows.filter({ hasText: 'Spin class' });
  await expect(spin).toHaveCount(1);
  await expect(spin.locator('.at')).toHaveText('18:30');
  await spin.scrollIntoViewIfNeeded();
  await shoot(page, 'today-thursday');
  // Plan week: Thursday has it, Friday none.
  await app.locator('.topbar').getByRole('button', { name: 'Plan week' }).tap();
  const thu = app.locator('li.fitday').filter({ has: page.locator('h3', { hasText: /^Thu/ }) }),
    fri = app.locator('li.fitday').filter({ has: page.locator('h3', { hasText: /^Fri/ }) });
  await expect(thu).toContainText('Spin class');
  await expect(fri).not.toContainText('Spin class');
  await thu.scrollIntoViewIfNeeded();
  await shoot(page, 'week-after');
  // Thursday's sheet: Back to Friday, which puts it back.
  await toTab(page, 'Today');
  await strip.nth(3).click();
  await rows.filter({ hasText: 'Spin class' }).locator('button.rowbtn').click();
  const back = sheet.getByRole('button', { name: 'Back to Friday' });
  await expect(back).toBeVisible();
  await shoot(page, 'back-to-friday');
  await back.click();
  await expect(sheet).toBeHidden();
  await expect(rows.filter({ hasText: 'Spin class' })).toHaveCount(0);
  await strip.nth(4).click();
  await expect(rows.filter({ hasText: 'Spin class' })).toHaveCount(1);
});
