// "Yes, add them" on Set sessions (owner, 25 Dec; Your week, 27 Dec): the sessions are listed under the question,
// "+ Add a session" opens the session sheet over it, and each row has ×. Yes with none added: Next says "Add a session,
// or choose No." and moves to "+ Add a session". No hides the list and the sessions aren't used; Yes again shows them.
// Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { addSetSession, logFood, pickOption, pickTicks } from './pick.ts';
import { aboutYou, stepTo } from './shell.ts';
import { who } from './fixture.ts';

const SETQ = 'Anything you already do on a fixed day?';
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

/** About you, Weight training and Cardio (Classes only), Your training and Your training week (Monday, Wednesday and
 *  Friday), Cardio, then Set sessions. */
async function toSets(page: Page, classes = false): Promise<void> {
  await aboutYou(page, { areas: ['Exercise', 'Nutrition'], quick: true });
  const plan = page.getByRole('group', { name: 'What do you want to plan?' });
  await plan.getByRole('button', { name: 'Weight training' }).click();
  if (classes) await plan.getByRole('button', { name: 'Cardio' }).click();
  await next(page).click();
  await expect(q(page)).toHaveText('Your training');
  await page.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Gym' }).click();
  await pickOption(page, 'Lifting so far', 'Some');
  await pickOption(page, 'Main aim', 'General fitness');
  await next(page).click();
  await expect(q(page)).toHaveText('Your training week');
  for (const d of ['Monday', 'Wednesday', 'Friday'])
    await page
      .getByRole('group', { name: 'Days you could lift', exact: true })
      .getByRole('button', { name: d })
      .click();
  // Not set to start with (L3, F2).
  await stepTo(page, 'Weight training sessions a week', '3');
  await page.getByRole('group', { name: 'How long', exact: true }).getByRole('button', { name: '45 min' }).click();
  await next(page).click();
  if (classes) {
    await expect(q(page)).toHaveText('Cardio');
    await page
      .getByRole('group', { name: 'Cardio you like', exact: true })
      .getByRole('button', { name: 'Classes' })
      .click();
    await next(page).click();
  }
  await expect(q(page)).toHaveText('Set sessions');
}
const yesNo = (page: Page, v: 'No' | 'Yes, add them') =>
  page.getByRole('radiogroup', { name: SETQ }).getByRole('radio', { name: v }).click();

test('Set sessions: Yes lists them with + Add, × removes one, No and Yes keep it; Classes answers Yes; the plan has it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'slimseta@example.com');
  await toSets(page, true);
  // Classes ticked on Cardio answers Yes here, with no class added by itself.
  const yesRadio = page.getByRole('radiogroup', { name: SETQ }).getByRole('radio', { name: 'Yes, add them' });
  await expect(yesRadio).toHaveAttribute('aria-checked', 'true');
  await expect(rows(page)).toHaveCount(0);
  await expect(page.locator('#sheet')).toHaveCount(0);
  // Yes with none added: Next says so and moves to "+ Add a session"; the page stays.
  await next(page).click();
  await expect(page.getByRole('alert')).toHaveText('Add a session, or choose No.');
  await expect(list(page).getByRole('button', { name: '+ Add a session' })).toBeFocused();
  // Two sessions from the sheet over the page, listed on it; Classes liked still asks for a class.
  await addSetSession(page, { act: 'Swim', day: 'Tuesday', how: 'Easy' });
  await addSetSession(page, { act: 'Cycle', day: 'Saturday', how: 'Hard' });
  await expect(rows(page)).toHaveCount(2);
  await next(page).click();
  await expect(page.getByRole('alert')).toHaveText('Add your class');
  await addSetSession(page, { act: 'A class', day: 'Thursday' });
  await expect(rows(page)).toHaveCount(3);
  // × removes one (the swim); the others stay.
  const swim = await rows(page).nth(0).locator('.what').textContent();
  await rows(page)
    .nth(0)
    .getByRole('button', { name: /^Remove / })
    .click();
  await expect(rows(page)).toHaveCount(2);
  // No hides the list; Yes shows it again, the sessions still there.
  await yesNo(page, 'No');
  await expect(list(page)).toHaveCount(0);
  await yesNo(page, 'Yes, add them');
  await expect(rows(page)).toHaveCount(2);
  await page.screenshot({ path: 'test-results/slimsets/set-sessions-390.png', fullPage: true });
  // A set session's day no longer holds a chip on (G5, Q3): back on Your training week, Saturday is off and taps on
  // and off like any day, with nothing said.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(q(page)).toHaveText('Your training week');
  const sat = page
    .getByRole('group', { name: 'Days you could lift', exact: true })
    .getByRole('button', { name: /^Saturday/ });
  await expect(sat).toHaveAttribute('aria-pressed', 'false');
  await sat.click();
  await expect(sat).toHaveAttribute('aria-pressed', 'true');
  await sat.click();
  await expect(sat).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-q="avail"] .fhint[role="status"]')).toHaveCount(0);
  await next(page).click();
  // Cardio: Classes still liked (No then Yes kept the class).
  await expect(q(page)).toHaveText('Cardio');
  await next(page).click();
  await expect(q(page)).toHaveText('Set sessions');
  await next(page).click();
  // Your week: the ride on Saturday, a set session (no Swap).
  await expect(q(page)).toHaveText('Your week');
  const satRow = page.locator('#app .ywrow').nth(5);
  await expect(satRow).toContainText(/ride/i);
  await expect(satRow.getByRole('button', { name: /^Swap/ })).toHaveCount(0);
  await next(page).click();
  await expect(q(page)).toHaveText('What you eat');
  await page.getByRole('radiogroup', { name: 'Diet' }).getByRole('radio', { name: 'No limits', exact: true }).click();
  await pickTicks(page, 'Allergies', ['None']);
  await logFood(page, 'Enter the day’s totals');
  await page.getByRole('radiogroup', { name: 'Meals a day' }).getByRole('radio', { name: '4', exact: true }).click();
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
  // Saturday's row (the first week starts today since the first-week fix, 31 Dec).
  await expect(week.locator('.fwday').filter({ hasText: /^Sat/ })).toContainText(/ride|cycle/i);
  await expect(week).not.toContainText(swim ?? 'nothing');
  await expect(week).not.toContainText(/swim/i);
  await page.context().close();
});

test('the set sessions at 320 and 390 px with 200% text: no overlap, no word split, nothing off the screen', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'slimsetb@example.com');
  await toSets(page);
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
        await page.screenshot({ path: `test-results/slimsets/set-sessions-${w}-text200.png`, fullPage: true });
    }
  await page.context().close();
});
