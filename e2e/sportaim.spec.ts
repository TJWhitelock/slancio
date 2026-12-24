// "Help with a sport" end to end (21 Dec; the sport-aim research, the owner's Recommended answers, mockups 1 to 3 and
// 6): "Which sport?" opens on the aim's page with nothing picked; Team sport offers "Add your match or training days"
// (the session sheet at Something else); Cycling is saved; Change programme shows the sport under the aim, and Your
// programme the one in-season line. Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { aboutYou, goTab, setupFlow } from './shell.ts';

async function phone(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}
const SPORTS = ['Running', 'Cycling', 'Team sport', 'Racket sport', 'Something else'];

test('Help with a sport: Which sport? on the aim page, a match added from Team sport, Cycling saved; Settings and Your programme read it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'sportaim@example.com');
  await aboutYou(page, { areas: ['Exercise'] });
  const seen: string[] = [];
  await setupFlow(page, {
    answers: { 'ex-what': ['Gym'] },
    on: {
      'gym-aim': async (p) => {
        const aims = p.getByRole('group', { name: 'What’s your aim?' });
        await aims.getByRole('button', { name: 'Help with a sport', exact: true }).click();
        // The page stays, with the question under it: five answers, none picked, each with its line.
        const sports = p.getByRole('group', { name: 'Which sport?' });
        await expect(sports.getByRole('button')).toHaveCount(5);
        for (const [i, s] of SPORTS.entries())
          await expect(sports.getByRole('button').nth(i)).toHaveText(new RegExp(`^${s}\\s*General fitness reps`));
        await expect(sports.getByRole('button', { pressed: true })).toHaveCount(0);
        // What is left only after Next (readiness R4).
        await expect(p.getByText('1 left: Which sport?')).toHaveCount(0);
        await expect(p.locator('#fl-q')).toHaveText('What’s your aim?');
        // Team sport stays, with the link; the link opens the session sheet at Something else, nothing filled in.
        await sports.getByRole('button', { name: /^Team sport/ }).click();
        await expect(sports.getByRole('button', { name: /^Team sport/ })).toHaveAttribute('aria-pressed', 'true');
        await p.getByRole('button', { name: 'Add your match or training days' }).click();
        const ss = p.locator('#sheet');
        await expect(
          ss.getByRole('radiogroup', { name: 'Activity' }).getByRole('radio', { name: 'Something else' }),
        ).toHaveAttribute('aria-checked', 'true');
        await expect(ss.getByLabel('Name')).toHaveValue('');
        await ss.getByLabel('Name').fill('Football');
        await ss.getByRole('group', { name: 'Days' }).getByRole('button', { name: 'Saturday' }).click();
        await ss.getByRole('radiogroup', { name: 'How hard' }).getByRole('radio', { name: 'Hard' }).click();
        await ss.getByRole('button', { name: 'Add', exact: true }).click();
        await expect(ss).toHaveCount(0);
        await expect(p.locator('#fl-q')).toHaveText('What’s your aim?');
        // Cycling, then Next (Next on every page, 23 Dec).
        await sports.getByRole('button', { name: /^Cycling/ }).click();
        await p.getByRole('button', { name: 'Next', exact: true }).click();
        await expect(p.locator('#fl-q')).toHaveText('How many workouts a week?');
      },
      'gym-lifts': async (p) => {
        await p.getByRole('group', { name: 'How many workouts a week?' }).getByRole('button', { name: '4' }).click();
      },
      'gym-split': async (p) => {
        await p.getByRole('button', { name: 'See the workouts' }).click();
        const sheet = p.locator('#sheet');
        await expect(sheet.getByText(/^Heavier sets of 5 to 8 reps: /)).toBeVisible();
        // Cycling: no bent-knee calf raise added (Q9).
        await expect(sheet.getByText(/seated (dumbbell )?calf raise/i)).toHaveCount(0);
        await sheet.getByRole('button', { name: 'Done', exact: true }).click();
        await p.getByRole('button', { name: /^Use / }).click();
      },
      // The match turned Cardio on, as Something else, and is listed with the set sessions.
      'cardio-acts': async (p) => {
        seen.push('cardio-acts');
        await expect(
          p
            .getByRole('group', { name: 'What cardio do you do, or want to do?' })
            .getByRole('button', { name: 'Something else' }),
        ).toHaveAttribute('aria-pressed', 'true');
      },
      'cardio-set': async (p) => {
        seen.push('cardio-set');
        await expect(p.getByRole('button', { name: /^Football/ })).toContainText('Saturday');
      },
    },
  });
  expect(seen).toEqual(['cardio-acts', 'cardio-set']);
  // Your programme: the one help line under Workouts.
  await goTab(page, 'Exercise');
  await page.goto('/#exercise/programme');
  const app = page.locator('#app');
  await expect(
    app.getByText(
      'During a season, one gym session a week is often enough to hold on to the strength you’ve built, as long as the weights stay heavy.',
    ),
  ).toBeVisible();
  // Change programme: Help with a sport, and Cycling under Which sport?.
  await app.getByRole('button', { name: 'Change programme' }).click();
  await expect(app.locator('.navbar h1')).toHaveText('Change programme');
  await expect(
    app
      .getByRole('radiogroup', { name: 'What you want from training' })
      .getByRole('radio', { name: 'Help with a sport' }),
  ).toHaveAttribute('aria-checked', 'true');
  const which = app.getByRole('radiogroup', { name: 'Which sport?' });
  await expect(which.getByRole('radio', { name: /^Cycling/ })).toHaveAttribute('aria-checked', 'true');
  // Another aim: no sport asked.
  await app
    .getByRole('radiogroup', { name: 'What you want from training' })
    .getByRole('radio', { name: 'General fitness' })
    .click();
  await expect(which).toHaveCount(0);
  await page.context().close();
});
