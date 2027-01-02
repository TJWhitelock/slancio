// The final set-up walk's study fixes (1 Jan), walked at 390 px as people do them: two subjects go one after another
// and never overlap a workout (N1), "Stop at the exam" is kept for each subject and asked for each in Settings (N2), and
// study whose time had gone on the start evening isn't owed (W10). Made-up people only.
import { expect, type Page, test } from '@playwright/test';
import { who } from './fixture.ts';
import { addSubject, pickTime } from './pick.ts';
import { aboutYou, setupFlow, toTab } from './shell.ts';

async function phone(
  browser: import('@playwright/test').Browser,
  baseURL: string | undefined,
  email: string,
  at: Date,
): Promise<Page> {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: who(email), url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(at);
  await page.goto('/');
  return page;
}
/** Minutes of a Your first week row ("Study · Biology · 2 h", "Full body A · about 45 min"). */
function minsOf(label: string): number {
  const h = /(\d+) h(?: (\d+))?/.exec(label),
    m = /(\d+) min/.exec(label);
  return h ? Number(h[1]) * 60 + Number(h[2] ?? 0) : m ? Number(m[1]) : 0;
}
const toMin = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** Opens the app on another day. */
async function dayAt(page: Page, at: Date): Promise<void> {
  await page.clock.setFixedTime(at);
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
}

test('two subjects at 16:00 with a workout at 18:00: one after the other, and each stops at its own exam', async ({
  browser,
  baseURL,
}) => {
  // Monday 18 Jan 2027, 08:00 (the walk's Monday, after the study stream's dates: days before keep what they had).
  const page = await phone(browser, baseURL, 'setupstudya@example.com', new Date(2027, 0, 18, 8, 0));
  await aboutYou(page, { areas: ['Exercise', 'Study'], quick: true, first: 'Ada' });
  await setupFlow(page, {
    // Lifting on Tuesday and Thursday at 18:00: Monday is free after study, Tuesday isn't.
    answers: {
      'ex-plan': ['Weight training'],
      'ex-days': ['Tuesday', 'Thursday'],
      'ex-lifts': '2',
      'gym-time': '18:00',
    },
    on: {
      study: async (p) => {
        await addSubject(p, 'Biology', 'Day', 2, 0, {
          days: 'Weekdays',
          exam: '2027-02-11',
          until: 'Stop at the exam',
        });
        await addSubject(p, 'Chemistry', 'Week', 6, 0, { exam: '2027-02-16', until: 'Stop at the exam' });
        await pickTime(p, 'Study time (optional)', '16:00');
      },
    },
    until: 'Your first week',
  });
  // Your first week: on every day, no study row overlaps another row.
  const days = page.getByRole('list', { name: 'Your first week' }).locator('li.fwday');
  await expect(days.first()).toBeVisible();
  let seen = 0;
  for (let i = 0; i < (await days.count()); i++) {
    const rows = await days
      .nth(i)
      .locator('.fwrow')
      .evaluateAll((els) =>
        els.map((e) => ({
          l: e.querySelector('span')?.textContent ?? '',
          at: e.querySelector('small')?.textContent ?? '',
        })),
      );
    const spans = rows.filter((r) => r.at).map((r) => ({ l: r.l, s: toMin(r.at), e: toMin(r.at) + minsOf(r.l) }));
    for (const a of spans)
      for (const b of spans)
        if (a !== b && (a.l.startsWith('Study') || b.l.startsWith('Study')))
          expect(a.s < b.e && b.s < a.e, `${a.l} and ${b.l} overlap`).toBe(false);
    seen += spans.filter((x) => x.l.startsWith('Study')).length;
  }
  // Monday: Biology at 16:00, Chemistry straight after it. Tuesday: Chemistry after the 18:00 workout.
  const mon = days.first(),
    tue = days.nth(1);
  await expect(mon.locator('.fwrow', { hasText: 'Biology' }).locator('small')).toHaveText('16:00');
  await expect(mon.locator('.fwrow', { hasText: 'Chemistry' }).locator('small')).toHaveText('18:00');
  await expect(tue.locator('.fwrow', { hasText: 'Biology' }).locator('small')).toHaveText('16:00');
  await expect(tue.locator('.fwrow', { hasText: 'Chemistry' }).locator('small')).toHaveText(/^(18:[3-5]\d|19:\d\d)$/);
  expect(seen).toBe(12);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();

  // Biology's exam day: Chemistry only. After it, Chemistry only. After both: nothing.
  const todaySec = page.getByRole('region', { name: 'Today', exact: true });
  await dayAt(page, new Date(2027, 1, 11, 8, 0));
  await toTab(page, 'Study');
  await expect(todaySec).toContainText('Chemistry');
  await expect(todaySec).not.toContainText('Biology');
  await dayAt(page, new Date(2027, 1, 12, 8, 0));
  await toTab(page, 'Study');
  await expect(todaySec).toContainText('Chemistry');
  await expect(todaySec).not.toContainText('Biology');
  await dayAt(page, new Date(2027, 1, 18, 8, 0));
  await toTab(page, 'Study');
  await expect(todaySec).toContainText('No study planned today');
  // Nothing is asked for after the exams.
  const subjects = page.getByRole('region', { name: 'Subjects', exact: true });
  await expect(subjects).not.toContainText('not planned');
  await expect(subjects).toContainText('Stopped at the exam');
  // Settings asks it for each subject, and keeps both answers after the exams.
  await page.goto('/#more/studyset');
  const app = page.locator('#app');
  await expect(app.getByRole('heading', { name: 'Subjects and exams' })).toBeVisible();
  for (const name of ['Biology', 'Chemistry'])
    await expect(
      app.getByRole('radiogroup', { name: `After the exam: ${name}` }).getByRole('radio', { name: 'Stop at the exam' }),
    ).toHaveAttribute('aria-checked', 'true');
  await expect(app).not.toContainText('Set the exam date first');
  await expect(app).not.toContainText('How long study runs');
  await page.context().close();
});

test('Tom starts on Thursday at 21:15: that evening’s study isn’t owed, today or in the week', async ({
  browser,
  baseURL,
}) => {
  // Thursday 7 Jan 2027, 21:15.
  const page = await phone(browser, baseURL, 'setupstudyb@example.com', new Date(2027, 0, 7, 21, 15));
  await aboutYou(page, { areas: ['Study'], quick: true, first: 'Tom' });
  await setupFlow(page, {
    on: {
      study: async (p) => {
        await addSubject(p, 'AWS Solutions Architect', 'Day', 1, 0, { days: 'Every day' });
        await pickTime(p, 'Study time (optional)', '19:30');
      },
    },
  });
  await expect(page.locator('#tabs')).toBeVisible();
  await toTab(page, 'Study');
  const subjects = page.getByRole('region', { name: 'Subjects', exact: true }),
    week = page.getByRole('region', { name: 'This week', exact: true });
  await expect(subjects).toContainText('Nothing more today');
  await expect(subjects).not.toContainText('not planned');
  await expect(week).toContainText('0 min of 3 h');
  await expect(week).toContainText('Need 1 h a day to get there');
  // Friday morning: 1 h a day for the three days, not 1 h 20.
  await dayAt(page, new Date(2027, 0, 8, 8, 0));
  await toTab(page, 'Study');
  await expect(subjects).toContainText('0 min of 1 h today');
  await expect(week).toContainText('0 min of 3 h');
  await expect(week).toContainText('Need 1 h a day to get there');
  await page.context().close();
});
