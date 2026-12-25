// "Yes, add them" on the slim first run's Your week (owner, 25 Dec, the Recommended mockup): the sessions are listed
// under the question on the same page, "+ Add a session" opens the session sheet over it, each row has ×, and there is
// no page after it. Yes with none added: Next says "Add a session, or choose No." and moves to "+ Add a session". No
// hides the list and the sessions aren't used; Yes again shows them. Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { addSetSession, pickOption, pickTicks } from './pick.ts';
import { aboutYou } from './shell.ts';
import { who } from './fixture.ts';

const SETQ = 'Matches, team training or classes on set days?';
async function phone(browser: Browser, baseURL: string, user: string, width = 390): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}
const q = (page: Page) => page.locator('#fl-q');
const next = (page: Page) => page.locator('section.flowstep > button.btn:not(.tonal):not(.text)');
const list = (page: Page) => page.locator('#app [data-q="cardio-list"]');
const rows = (page: Page) => list(page).locator('.row.subjrow');

/** About you and Your training, up to Your week with Monday, Wednesday and Friday. */
async function toYourWeek(page: Page): Promise<void> {
  await aboutYou(page, { areas: ['Exercise', 'Nutrition'], quick: true });
  await expect(q(page)).toHaveText('Your training');
  await page.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Gym' }).click();
  await pickOption(page, 'Lifting so far', 'Some');
  await pickOption(page, 'Main aim', 'General fitness');
  await next(page).click();
  await expect(q(page)).toHaveText('Your week');
  for (const d of ['Monday', 'Wednesday', 'Friday'])
    await page
      .getByRole('group', { name: 'Days you could train', exact: true })
      .getByRole('button', { name: d })
      .click();
}
const yesNo = (page: Page, v: 'No' | 'Yes, add them') =>
  page.getByRole('radiogroup', { name: SETQ }).getByRole('radio', { name: v }).click();

test('Yes lists the sessions on Your week: add two, remove one, No and Yes keep it, then the plan has it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'slimseta@example.com');
  await toYourWeek(page);
  await expect(list(page)).toHaveCount(0);
  // Classes and the answer agree: ticking Classes answers Yes and shows the list, with no class added by itself;
  // No unticks Classes and hides the list.
  const classes = page
      .getByRole('group', { name: 'Cardio you like (optional)', exact: true })
      .getByRole('button', { name: 'Classes' }),
    yesRadio = page.getByRole('radiogroup', { name: SETQ }).getByRole('radio', { name: 'Yes, add them' });
  await classes.click();
  await expect(yesRadio).toHaveAttribute('aria-checked', 'true');
  await expect(list(page).getByRole('button', { name: '+ Add a session' })).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  await expect(page.locator('#sheet')).toHaveCount(0);
  await yesNo(page, 'No');
  await expect(classes).toHaveAttribute('aria-pressed', 'false');
  await expect(list(page)).toHaveCount(0);
  await yesNo(page, 'Yes, add them');
  // Yes doesn't open the sheet: the person taps "+ Add a session".
  await page.waitForTimeout(800);
  await expect(page.locator('#sheet')).toHaveCount(0);
  await expect(list(page).getByRole('button', { name: '+ Add a session' })).toBeVisible();
  // Yes with none added: Next says so and moves to "+ Add a session"; the page stays.
  await next(page).click();
  await expect(page.getByRole('alert')).toHaveText('Add a session, or choose No.');
  await expect(list(page).getByRole('button', { name: '+ Add a session' })).toBeFocused();
  await expect(q(page)).toHaveText('Your week');
  // Two sessions from the sheet over the page, listed on it.
  await addSetSession(page, { act: 'Swim', day: 'Tuesday', how: 'Easy' });
  await expect(q(page)).toHaveText('Your week');
  await addSetSession(page, { act: 'Cycle', day: 'Saturday', how: 'Hard' });
  await expect(rows(page)).toHaveCount(2);
  await expect(list(page).getByRole('button', { name: '+ Add another' })).toBeVisible();
  // A set session's day stays a training day: Saturday's chip is on and won't go off.
  const sat = page
    .getByRole('group', { name: 'Days you could train', exact: true })
    .getByRole('button', { name: /^Saturday/ });
  await expect(sat).toHaveAttribute('aria-pressed', 'true');
  await sat.click();
  await expect(sat).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-q="avail"] .fhint')).toHaveText(/^Saturday stays on: your /);
  // × removes one (the swim); the ride stays.
  const swim = await rows(page).nth(0).locator('.what').textContent(),
    ride = await rows(page).nth(1).locator('.what').textContent();
  await rows(page)
    .nth(0)
    .getByRole('button', { name: /^Remove / })
    .click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).locator('.what')).toHaveText(ride ?? '');
  // Unticking Classes leaves the answer alone.
  await classes.click();
  await expect(classes).toHaveAttribute('aria-pressed', 'true');
  await classes.click();
  await expect(yesRadio).toHaveAttribute('aria-checked', 'true');
  await expect(rows(page)).toHaveCount(1);
  // No (with Classes ticked) unticks Classes and hides the list; Yes shows it again, the ride still there.
  await classes.click();
  await yesNo(page, 'No');
  await expect(classes).toHaveAttribute('aria-pressed', 'false');
  await expect(list(page)).toHaveCount(0);
  // The "Saturday stays on" line goes with No (the session no longer holds the day).
  await expect(page.locator('[data-q="avail"] .fhint')).not.toHaveText(/stays on/);
  await yesNo(page, 'Yes, add them');
  await expect(rows(page).locator('.what')).toHaveText(ride ?? '');
  await page.screenshot({ path: 'test-results/slimsets/your-week-390.png', fullPage: true });
  // Next goes on to Nutrition: no page after Your week.
  await next(page).click();
  await expect(q(page)).toHaveText('What you eat');
  await page.getByRole('radiogroup', { name: 'Diet' }).getByRole('radio', { name: 'Everything', exact: true }).click();
  await pickTicks(page, 'Allergies', ['None']);
  await next(page).click();
  await expect(q(page)).toHaveText('Your targets');
  await page.getByLabel('Height (cm)').fill('170');
  await page.getByLabel('Weight (kg)').fill('70');
  await page
    .getByRole('radiogroup', { name: 'Day to day' })
    .getByRole('radio', { name: 'Sitting', exact: true })
    .click();
  await page.getByRole('radiogroup', { name: 'Your weight' }).getByRole('radio').nth(1).click();
  await next(page).click();
  // The plan has the ride on Saturday, and not the swim.
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  const week = page.getByRole('list', { name: 'Your first week' });
  await expect(week.locator('.fwday').nth(5)).toContainText(/ride|cycle/i);
  await expect(week).not.toContainText(swim ?? 'nothing');
  await expect(week).not.toContainText(/swim/i);
  await page.context().close();
});

test('the sessions on Your week at 320 and 390 px with 200% text: no overlap, no word split, nothing off the screen', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'slimsetb@example.com');
  await toYourWeek(page);
  await yesNo(page, 'Yes, add them');
  await addSetSession(page, { act: 'A class', day: 'Tuesday' });
  await addSetSession(page, { act: 'Cycle', day: 'Saturday', how: 'Hard' });
  await expect(rows(page)).toHaveCount(2);
  for (const w of [320, 390])
    for (const fs of ['0.9', '1.35']) {
      await page.setViewportSize({ width: w, height: 844 });
      const m = await page.evaluate((f) => {
        document.documentElement.style.setProperty('--fs', f);
        document.documentElement.style.fontSize = '200%';
        const hit = (a: DOMRect, b: DOMRect) =>
          a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
        const out: string[] = [];
        const rs = [...document.querySelectorAll('#app [data-q="cardio-list"] > *')];
        rs.forEach((r, i) => {
          const lbl = r.querySelector('.lbl')?.getBoundingClientRect(),
            x = r.querySelector('.iconbtn.x')?.getBoundingClientRect();
          if (lbl && x && hit(lbl, x)) out.push(`row ${i}: words under ×`);
          if (x && (x.width < 43.5 || x.height < 43.5)) out.push(`row ${i}: × under 44px`);
          const next = rs[i + 1];
          if (next && hit(r.getBoundingClientRect(), next.getBoundingClientRect())) out.push(`rows ${i} and ${i + 1}`);
        });
        // Words split over two lines on the page (a hyphen, slash or dot may break a line).
        const walk = document.createTreeWalker(document.getElementById('app') as Node, NodeFilter.SHOW_TEXT);
        for (let t = walk.nextNode(); t; t = walk.nextNode()) {
          const el = t.parentElement;
          if (!el || el.closest('.sr,[hidden]')) continue;
          for (const mm of (t.textContent ?? '').matchAll(/[^\s\-‐–—/·]+/g)) {
            const rg = document.createRange();
            rg.setStart(t, mm.index);
            rg.setEnd(t, mm.index + mm[0].length);
            if (new Set([...rg.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top))).size > 1)
              out.push(`"${mm[0]}" split`);
          }
        }
        return { out, w: document.documentElement.scrollWidth };
      }, fs);
      expect.soft(m.out, `${w}px, type ${fs}`).toEqual([]);
      expect.soft(m.w, `${w}px, type ${fs}: width`).toBeLessThanOrEqual(w);
      if (fs === '1.35')
        await page.screenshot({ path: `test-results/slimsets/your-week-${w}-text200.png`, fullPage: true });
    }
  await page.context().close();
});
