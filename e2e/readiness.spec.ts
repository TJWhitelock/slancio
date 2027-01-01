// Readiness review batches A and B (23 Dec): a new plan says nothing untrue on day one, and the visual bugs it found.
// Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { fixtureLogs, fixturePlan, seed } from './fixture.ts';
import { closeSettings, firstRun, goTab, openSettings, setupFlow, toTab, toTrends, toWeekReview } from './shell.ts';

/** Wednesday 23 Dec 2026, 09:00. */
const WED = new Date(2026, 11, 23, 9, 0);

async function phone(
  browser: Browser,
  baseURL: string,
  user: string,
  o: { dark?: boolean; w?: number; docs?: string } = {},
): Promise<Page> {
  const dark = !!o.dark;
  const ctx = await browser.newContext({
    viewport: { width: o.w ?? 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: dark ? 'dark' : 'light',
  });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(WED);
  if (o.docs) await seed(page, o.docs);
  await page.goto('/');
  if (o.docs) await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
/** The WCAG contrast ratio of two computed colours ("rgb(…)" or "rgba(…)"). */
function contrast(a: string, b: string): number {
  const lum = (c: string): number => {
    const [r = 0, g = 0, bl = 0] = (c.match(/[\d.]+/g) ?? []).map(Number).map((v) => {
      const x = v / 255;
      return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
const TODAY = '2026-12-23';
/** How far the page goes past the screen's width (0 when nothing scrolls sideways). On a phone a page too wide makes
 *  the layout wider than the screen, so the screen's own width is the measure. Polled: a page sliding in is wider for
 *  a moment. */
const pastEdge = (page: Page): Promise<number> =>
  page.evaluate(() => Math.max(document.documentElement.scrollWidth, innerWidth) - screen.width);

test('A cardio-only plan starting with walking: no gym screens, walks named as walks (B2, R5)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'readycardio@example.com');
  await firstRun(page, { first: 'Jo', areas: ['Exercise'], flow: 'stay' });
  await setupFlow(page, {
    answers: {
      'ex-plan': ['Cardio'],
      // Any day you could train.
      'ex-days': ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
      'ex-cardio': ['Run'],
      'cardio-run': 'I’d rather start with walking',
    },
  });
  await expect(page.locator('#tabs')).toBeVisible();
  const app = page.locator('#app');
  // Today: the top card asks for nothing gym.
  await expect(app.locator('.todayhero')).toBeVisible();
  await expect.soft(app.locator('.todayhero')).not.toContainText(/Start (a )?workout/);
  await page.screenshot({ path: 'test-results/ready-b2-today.png', fullPage: true });
  // Exercise: no gym card, Lifts row, Lifts chart or programme row.
  await goTab(page, 'Exercise');
  await expect(app.getByRole('heading', { name: 'This week' })).toBeVisible();
  await expect.soft(app.getByRole('button', { name: /Start workout/ })).toHaveCount(0);
  await expect.soft(app.getByText('Next up', { exact: true })).toHaveCount(0);
  await expect.soft(app.locator('.thisweek .row', { hasText: 'Lifts' })).toHaveCount(0);
  await expect.soft(app.locator('#lifts-h')).toHaveCount(0);
  await expect.soft(app.getByRole('button', { name: /^Your programme/ })).toHaveCount(0);
  // R5: walks, not runs.
  await expect.soft(app).not.toContainText('Easy run');
  await page.screenshot({ path: 'test-results/ready-b2-exercise.png', fullPage: true });
  await app.locator('.topbar').getByRole('button', { name: 'Cardio plan' }).click();
  await expect(app.locator('.navbar h1')).toHaveText('Cardio plan');
  await expect.soft(app).toContainText('2 walks a week');
  await expect.soft(app).toContainText('Thursday: Brisk walk');
  // Set up on this Wednesday: the first week's walks go on the days left (first-week fix, 31 Dec: Monday's is not lost),
  // Thursday and Sunday, so this week has both.
  await expect.soft(app).toContainText('Sunday: Brisk walk');
  await expect.soft(app).toContainText('This week: Walk · 1 h.');
  await expect.soft(app).not.toContainText(/Easy run|runs a week|Run · /);
  await expect.poll(() => pastEdge(page), { message: 'Cardio plan wider than the screen by' }).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'test-results/ready-r5-cardioplan.png', fullPage: true });
  // Settings: the Exercise row has no gym programme in it.
  await openSettings(page);
  await expect.soft(app.getByRole('button', { name: /^Exercise/ })).not.toContainText('Your own');
  await expect.poll(() => pastEdge(page), { message: 'Settings wider than the screen by' }).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'test-results/ready-b2-settings.png', fullPage: true });
  await toTab(page, 'Today');
  await page.context().close();
});

test('A gym plan made on a Wednesday counts its workouts that week (B1)', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'readygym@example.com'),
    app = page.locator('#app');
  // With Your week, so the gym days are on the schedule (as the review's walk had it).
  await firstRun(page, { first: 'Lee', areas: ['Exercise', 'Your week'], flow: 'stay' });
  await setupFlow(page);
  await goTab(page, 'Exercise');
  // Monday, Wednesday and Friday, set up on the Wednesday: the plan starts that day (G3a), so its first week counts the
  // gym days from the start, Wednesday and Friday.
  await expect(app.locator('.thisweek .row', { hasText: 'Lifts' }).locator('.val')).toHaveText('0 of 2');
  await page.screenshot({ path: 'test-results/ready-b1-exercise.png', fullPage: true });
  await page.context().close();
});

test('A gym plan without Your week counts its workouts a week', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'readyrun@example.com'),
    app = page.locator('#app');
  await firstRun(page, { first: 'Ash', areas: ['Exercise'], flow: 'stay' });
  await setupFlow(page);
  await goTab(page, 'Exercise');
  // As above: from a Wednesday start, Wednesday's and Friday's workouts this week.
  await expect(app.locator('.thisweek .row', { hasText: 'Lifts' }).locator('.val')).toHaveText('0 of 2');
  await page.context().close();
});

test('Settings, Week review, Trends and Nutrition look right with a month of data (R1, R10, R13, R15, R16, P4, P7)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'readyset@example.com', { docs: fixtureLogs(TODAY) }),
    app = page.locator('#app');
  // R13: at 390px a hub row's value is on one line beside the title, or under it; never two lines beside it.
  await openSettings(page);
  await expect.poll(() => pastEdge(page), { message: 'Settings wider than the screen by' }).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'test-results/ready-r13-settings.png', fullPage: true });
  const rows = await app.locator('.group button.rowb:has(> .val)').evaluateAll((els) =>
    els.map((el) => {
      const what = el.querySelector('.what')?.getBoundingClientRect(),
        val = el.querySelector('.val') as HTMLElement,
        v = val.getBoundingClientRect(),
        lh = Number.parseFloat(getComputedStyle(val).lineHeight) || 20;
      return { t: el.textContent, beside: !!what && v.top < what.bottom - 1, lines: Math.round(v.height / lh) };
    }),
  );
  for (const r of rows) if (r.beside) expect.soft(r.lines, r.t ?? '').toBeLessThanOrEqual(1);
  // R1: the chosen weigh-in days can be read.
  await app.getByRole('button', { name: /^What you track/ }).click();
  await app.getByRole('button', { name: /^Weigh-ins/ }).click();
  const on = app.getByRole('radiogroup', { name: 'How often you weigh in' }).getByRole('radio', { checked: true });
  await expect(on).toHaveText('Mon, Wed, Fri');
  const [fg, bg] = await on.evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
  expect.soft(contrast(fg ?? '', bg ?? ''), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
  await page.screenshot({ path: 'test-results/ready-r1-weighins.png', fullPage: true });
  // Settings › Exercise asks no sessions a week: that is set-up's Cardio page (Your week, 27 Dec; the old Cardio and
  // classes page went, set-up audit C15).
  await page.keyboard.press('Escape');
  await openSettings(page);
  await app.getByRole('button', { name: /^Exercise/ }).click();
  await expect.soft(app.getByText('Sessions a week', { exact: true })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/ready-r16-cardio.png', fullPage: true });
  // R15: no "Ongoing · no end date" over "No cardio plan yet". The Cardio plan opens from Exercise's top bar (the old
  // Cardio and classes page that also linked it went, set-up audit C15).
  await closeSettings(page);
  await toTab(page, 'Exercise');
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
  await expect(app.getByRole('heading', { name: 'No cardio plan yet' })).toBeVisible();
  await expect.soft(app.locator('.cphero .over')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/ready-r15-cardioplan.png', fullPage: true });
  // R10: Week review's letters have their key.
  await toWeekReview(page);
  await expect.soft(app.locator('.wlegend')).toBeVisible();
  await expect.poll(() => pastEdge(page), { message: 'Week review wider than the screen by' }).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'test-results/ready-r10-week.png', fullPage: true });
  // P7: Trends' "About these charts" is in the top bar.
  await toTrends(page);
  await expect.soft(app.locator('.navbar').getByRole('button', { name: 'About these charts' })).toBeVisible();
  await page.screenshot({ path: 'test-results/ready-p7-trends.png' });
  // P4: the Body card's text starts at the card's left edge.
  await toTab(page, 'Nutrition');
  const card = app.locator('.bodycard');
  await card.scrollIntoViewIfNeeded();
  const [cl, tl] = await card.evaluate((el) => [
    el.getBoundingClientRect().left + Number.parseFloat(getComputedStyle(el).paddingLeft),
    (el.querySelector('.what') as HTMLElement).getBoundingClientRect().left,
  ]);
  expect.soft(Math.abs((tl ?? 0) - (cl ?? 0))).toBeLessThanOrEqual(1);
  await card.screenshot({ path: 'test-results/ready-p4-body.png' });
  await page.context().close();
});

test('Nutrition with no weigh-ins: no gap in the Body card (P4)', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'readyweigh@example.com', { docs: fixturePlan(WED) }),
    app = page.locator('#app');
  await toTab(page, 'Nutrition');
  const card = app.locator('.bodycard');
  await card.scrollIntoViewIfNeeded();
  await expect(card).toContainText('No weigh-ins yet');
  const gap = await card.evaluate((el) => {
    const what = (el.querySelector('.lbl') as HTMLElement).getBoundingClientRect(),
      btn = (el.querySelector('button') as HTMLElement).getBoundingClientRect();
    return btn.top - what.bottom - Number.parseFloat(getComputedStyle(el).rowGap || '0');
  });
  expect.soft(gap).toBeLessThanOrEqual(1);
  await card.screenshot({ path: 'test-results/ready-p4-empty.png' });
  await page.context().close();
});

test('Track macros by the day: one way to enter the totals, and no stray rule on Aim per meal (P5)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'readyfood@example.com', { docs: fixtureLogs(TODAY, 'mfp') }),
    app = page.locator('#app');
  await toTab(page, 'Nutrition');
  await expect(app.getByRole('button', { name: 'Enter today’s totals' })).toBeVisible();
  await expect.soft(app.getByRole('button', { name: /^Today’s totals/ })).toHaveCount(0);
  const aims = app.locator('table.aims');
  await aims.scrollIntoViewIfNeeded();
  await expect.soft(aims.locator('thead td').first()).toHaveCSS('border-top-width', '0px');
  await page.screenshot({ path: 'test-results/ready-p5-nutrition.png', fullPage: true });
  await page.context().close();
});

test('Dark mode: Today’s "This day" button can be seen (R9)', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'readydark@example.com', { dark: true, docs: fixtureLogs(TODAY) }),
    btn = page.locator('#app .topbar').getByRole('button', { name: 'This day' });
  await expect(btn).toBeVisible();
  const [fill, bar] = await btn.evaluate((el) => {
    let b = el as HTMLElement | null,
      bg = 'rgba(0, 0, 0, 0)';
    while (b && /rgba\(0, 0, 0, 0\)|transparent/.test(bg)) {
      bg = getComputedStyle(b).backgroundColor;
      b = b.parentElement;
    }
    return [getComputedStyle(el.querySelector('circle') as Element).fill, bg];
  });
  expect(
    contrast(fill ?? '', (bar ?? '').replace(/rgba\(([^,]+),([^,]+),([^,]+),[^)]+\)/, 'rgb($1,$2,$3)')),
  ).toBeGreaterThanOrEqual(3);
  await page.locator('#app .topbar').screenshot({ path: 'test-results/ready-r9-topbar.png' });
  await page.context().close();
});

test('At 320px the Lifts count stays on one line (P6)', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'readyrows@example.com', { w: 320, docs: fixtureLogs(TODAY) }),
    app = page.locator('#app');
  await goTab(page, 'Exercise');
  const val = app.locator('.thisweek .row', { hasText: 'Lifts' }).locator('.val');
  await expect(val).toHaveText(/^\d+ of \d+$/);
  const lines = await val.evaluate((el) =>
    Math.round(el.getBoundingClientRect().height / (Number.parseFloat(getComputedStyle(el).lineHeight) || 20)),
  );
  expect(lines).toBe(1);
  // And inside its list, not past its edge.
  const [vr, lr] = await val.evaluate((el) => {
    const list = el.closest('.thisweek') as HTMLElement;
    return [
      el.getBoundingClientRect().right,
      list.getBoundingClientRect().right - Number.parseFloat(getComputedStyle(list).paddingRight),
    ];
  });
  expect(vr ?? 0).toBeLessThanOrEqual((lr ?? 0) + 0.5);
  await app.locator('.thisweek').screenshot({ path: 'test-results/ready-p6-lifts.png' });
  await page.context().close();
});

test('The calculator’s day page has no stray rule above Exercise (P5)', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'readylifts@example.com');
  await firstRun(page, { first: 'Kim', areas: ['Exercise', 'Nutrition'], flow: 'stay' });
  await setupFlow(page, {
    until: 'calc-day',
    on: {
      'diet-main': async () => {
        await page
          .getByRole('radiogroup', { name: 'What do you eat?' })
          .getByRole('radio', { name: 'No limits', exact: true })
          .click();
        await page.getByRole('group', { name: 'Allergies' }).getByRole('button', { name: 'None', exact: true }).click();
        await page
          .getByRole('group', { name: 'How you’ll log food', exact: true })
          .getByRole('button', { name: 'Enter the day’s totals', exact: true })
          .click();
        await page
          .getByRole('radiogroup', { name: 'A daily goal for calories and protein' })
          .getByRole('radio', { name: 'Work them out for me' })
          .click();
      },
    },
  });
  const row = page.locator('section.flowstep[data-page="calc-day"] .row', { hasText: 'Exercise' });
  await expect(row).toBeVisible();
  await expect(row.locator('xpath=..')).toHaveCSS('border-top-left-radius', '0px');
  await page.locator('section.flowstep').screenshot({ path: 'test-results/ready-p5-calcday.png' });
  await page.context().close();
});

test('Dark mode: the chosen weigh-in days can be read (R1)', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'readydarkweigh@example.com', { dark: true, docs: fixtureLogs(TODAY) }),
    app = page.locator('#app');
  await openSettings(page);
  await app.getByRole('button', { name: /^What you track/ }).click();
  await app.getByRole('button', { name: /^Weigh-ins/ }).click();
  const on = app.getByRole('radiogroup', { name: 'How often you weigh in' }).getByRole('radio', { checked: true });
  await expect(on).toHaveText('Mon, Wed, Fri');
  const [fg, bg] = await on.evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
  expect(contrast(fg ?? '', bg ?? ''), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
  await page.screenshot({ path: 'test-results/ready-r1-weighins-dark.png' });
  await page.context().close();
});

test('At 320px with the largest type and 200% text, the changed screens fit the screen', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(480_000);
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'readybigtext@example.com', { w: 320, docs: fixtureLogs(TODAY, 'mfp') });
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--fs', '1.35');
    document.documentElement.style.fontSize = '200%';
  });
  const pages: Record<string, string> = {
    '#today': 'Wed 23 Dec',
    '#exercise': 'Health',
    '#diet': 'Health',
    '#exercise/cardio': 'Cardio plan',
    '#you/week': 'Week review',
    '#you/trends': 'Trends',
    '#more': 'Settings',
    '#more/weighins': 'Weigh-ins',
  };
  for (const [h, heading] of Object.entries(pages)) {
    await page.evaluate((x) => {
      location.hash = x;
    }, h);
    await expect(page.locator('#app h1').first()).toHaveText(heading);
    await expect.poll(() => pastEdge(page), { message: `${h}: wider than the screen by` }).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/ready-200-${h.replace(/\W+/g, '-').slice(1)}.png`, fullPage: true });
  }
  await page.context().close();
});
