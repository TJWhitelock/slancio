// Review item 29 in a real browser: a phone changes its plan with no signal while another device saves other settings.
// Back online, its save is refused (409), the two plans are combined field by field against the copy both started from,
// and the combined plan is saved: the other device's calories and allergy stay, with this phone's change.
import { test, expect, type Page } from '@playwright/test';
import { fixturePlan, seed, who } from './fixture.ts';
import { openSettings } from './shell.ts';

type Plan = { settings: { kcal: number; look: string; matchPhone: boolean; mealPrefs: { allergens: string[] } } };
const account = async (p: Page): Promise<{ user: string; t: number; data: Plan }> => {
  const r = (await (await p.request.get('/api/docs', { headers: { Accept: 'application/json' } })).json()) as {
    user: string;
    docs: { cfg: { t: number; data: Plan } };
  };
  return { user: r.user, ...r.docs.cfg };
};

test('a stale phone’s change and another device’s newer settings are both kept', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: who('planmerge@example.com'), url: baseURL }]);
  const a = await ctx.newPage();
  await a.goto('/');
  await seed(a, fixturePlan());
  await a.reload();
  await expect(a.locator('#tabs')).toHaveCount(1);
  const before = await account(a);

  // No signal: Dark is picked on this phone, and its save can't be sent.
  await a.request.post('/__mode', { data: 'down' });
  await openSettings(a);
  await a.getByRole('button', { name: /^Appearance/ }).click();
  await a.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: 'Dark' }).click();
  // Waiting to be sent, and its first try (a moment after the tap) has found no signal.
  await expect.poll(() => a.evaluate(() => localStorage.getItem('plantracker:pending') ?? '')).toContain('cfg');
  await a.waitForTimeout(2500);
  const mine = (await a.evaluate(() => JSON.parse(localStorage.getItem('plantracker:cfg') ?? 'null'))) as {
    data: Plan;
  };
  expect(mine.data.settings.look).not.toBe(before.data.settings.look);

  // Meanwhile the other device saves 2,500 kcal and a milk allergy, as its app would.
  await a.request.post('/__mode', { data: 'ok' });
  const theirs = structuredClone(before.data);
  theirs.settings.kcal = 2500;
  theirs.settings.mealPrefs.allergens = ['milk'];
  const put = await a.request.put('/api/docs/cfg', {
    headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin', 'X-Slancio-Account': before.user },
    data: { base: before.t, data: theirs },
  });
  expect(put.ok()).toBe(true);

  // Back online, this phone's next try is refused, combined here and sent: both changes are in the account.
  await expect
    .poll(
      async () => {
        const s = (await account(a)).data.settings;
        return [s.kcal, s.mealPrefs.allergens, s.look, s.matchPhone];
      },
      { timeout: 30_000 },
    )
    .toEqual([2500, ['milk'], mine.data.settings.look, mine.data.settings.matchPhone]);
  await expect.poll(() => a.evaluate(() => localStorage.getItem('plantracker:pending') ?? '')).not.toContain('cfg');
  await a.reload();
  const kept = (await a.evaluate(() => JSON.parse(localStorage.getItem('plantracker:cfg') ?? 'null'))) as {
    data: Plan;
  };
  expect([kept.data.settings.kcal, kept.data.settings.mealPrefs.allergens]).toEqual([2500, ['milk']]);
  await ctx.close();
});
