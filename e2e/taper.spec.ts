// Phase 16b, easing training before the exam: in the last two weeks, Train says so, plans a session fewer and a set
// fewer of each, nothing added to study (ranked list 1, 17 Dec), Study asks once whether to ease, and the switch in
// Settings turns it off.
import { test, expect } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { toTab, openSettings, youStudy } from './shell.ts';
import { setExamDate } from './pick.ts';

test('the exam fortnight eases training, adds no study, is asked about once, and can be switched off', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'taper@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  // This week's Monday, or the first week that adds nothing to study (dated.ts FREED_STUDY_UNTIL) if that is later.
  const n = new Date(),
    now = new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7), 9, 0),
    from = new Date(2026, 11, 21, 9, 0),
    mon = now < from ? from : now;
  await page.clock.setFixedTime(mon);
  await page.goto('/');
  await page.getByText('I was sent a profile file').click();
  await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
  await page.click('text=Import and start');
  await expect(page.locator('#tabs')).toBeVisible();
  // Before an exam date: no switch, a normal week.
  await toTab(page, 'Exercise');
  await expect(page.locator('#app')).toContainText(/Lifts\s*0 of 3/);
  // The exam and its easing are on Study's Plans and exams (14 Dec).
  await openSettings(page);
  await page.getByRole('button', { name: /^Study, / }).click();
  await expect(page.getByRole('switch', { name: 'Ease training before the exam' })).toHaveCount(0);
  // An exam ten days from Monday: this whole week is in the last two weeks.
  const exam = new Date(mon.getTime() + 10 * 864e5);
  const iso = `${exam.getFullYear()}-${String(exam.getMonth() + 1).padStart(2, '0')}-${String(exam.getDate()).padStart(2, '0')}`;
  await setExamDate(page, iso);
  const sw = page.getByRole('switch', { name: 'Ease training before the exam' });
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await toTab(page, 'Exercise');
  await expect(page.locator('.callout').filter({ hasText: 'Exam in' })).toContainText('Exam in 10 days.');
  await expect(page.locator('.callout').filter({ hasText: 'Exam in' })).toContainText('One session fewer this week');
  await expect(page.locator('#app')).toContainText(/Lifts\s*0 of 2/);
  // A list of what the week holds, with no full stop (L1 r1a #15); since L4 it starts with today's exercises.
  await expect(page.locator('.traincard .hsub').first()).toHaveText(
    /^\d+ exercises · About 60 min · Exam fortnight: a session fewer this week$/,
  );
  // The first exercise (hip thrust, 3 sets in the plan) has one set fewer.
  await page.getByRole('button', { name: 'Start workout' }).click();
  await expect(page.locator('.wex .wsub')).toHaveText('2 sets · 8–12 reps · rest 2 to 3 min');
  await toTab(page, 'Study');
  // Ranked list 1 (17 Dec): nothing is added to study, and easing is an offer. This plan eased before it was one, so
  // Study asks whether to keep it.
  const plans = page.getByRole('region', { name: 'Plans', exact: true }),
    offer = plans.getByRole('region', { name: 'Ease training before the exam?' });
  await expect(plans).not.toContainText('more study');
  await expect(offer).toContainText('Nothing extra goes to study. Easing is on at the moment.');
  await expect(await youStudy(page)).toContainText('of 5 h');
  // Train as normal: easing off from today, the question gone, with Undo.
  await toTab(page, 'Study');
  await offer.getByRole('button', { name: 'Train as normal' }).click();
  await expect(offer).toHaveCount(0);
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await expect(offer.getByRole('button', { name: 'Keep easing' })).toBeVisible();
  await offer.getByRole('button', { name: 'Train as normal' }).click();
  await expect(offer).toHaveCount(0);
  await toTab(page, 'Exercise');
  await expect(page.locator('#app')).not.toContainText('Exam in'); // the usual week-one tip is back
  await page.getByRole('button', { name: 'Resume workout' }).click();
  await expect(page.locator('.wex .wsub')).toHaveText('3 sets · 8–12 reps · rest 2 to 3 min');
  await openSettings(page);
  await page.getByRole('button', { name: /^Study, / }).click();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  // The switch turns it back on, as before; the question isn't asked again for this exam.
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await toTab(page, 'Study');
  await expect(offer).toHaveCount(0);
  await expect(await youStudy(page)).toContainText('of 5 h');
  // Switched off: back to a normal week.
  await openSettings(page);
  await page.getByRole('button', { name: /^Study, / }).click();
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await toTab(page, 'Exercise');
  await expect(page.locator('#app')).not.toContainText('Exam in');
  // Training not tracked: nothing to ease, so no switch.
  await openSettings(page);
  await page.getByRole('button', { name: /^What you track/ }).click();
  await page.getByRole('switch', { name: /^Exercise/ }).click(); // Phase L2: the area is Exercise
  await page.getByRole('button', { name: 'Back to Settings' }).click();
  await page.getByRole('button', { name: /^Study, / }).click();
  await expect(page.getByRole('switch', { name: 'Ease training before the exam' })).toHaveCount(0);
  await ctx.close();
});
