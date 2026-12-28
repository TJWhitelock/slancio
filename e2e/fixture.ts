// A made-up plan and month of logs for the tests, and a way to put them in a test account. The plan is the starter plan with
// names nobody would type, so the tests can tell whose plan is on screen. It holds no real person's data.
import { test, type Page } from '@playwright/test';
import { iso, wkStart } from '../src/shared/model/dates.ts';
import { defaultCfg } from '../src/shared/model/defaults.ts';

/** Letters for this run of the test: none the first time, more for a repeat (--repeat-each) or a retry. The server is
 *  shared by a whole run, so a test run again would meet the account its first run set up (a handle already chosen, a
 *  plan already made); with these it signs in as a fresh made-up person of its own each time. Letters only, as the local
 *  server's test sign-in takes (letters@example.com). */
export function again(): string {
  const { repeatEachIndex: r, retry } = test.info(),
    abc = (n: number): string => (n ? abc(Math.floor(n / 26)) + String.fromCharCode(97 + (n % 26)) : '');
  return (r ? `r${abc(r)}` : '') + (retry ? `t${abc(retry)}` : '');
}
/** The test's own made-up person for this run: `name@example.com`, with again()'s letters before the @. */
export const who = (email: string): string => email.replace('@', `${again()}@`);

export const MARK = {
  workout: 'Fixturelift Alpha',
  className: 'Fixtureclass Barre',
  block: 'Fixtureblock Reading',
} as const;

/** The test account's documents (`docs`), holding only the plan. The plan starts on this week's Monday, as the starter plan does, or with `week` on
 *  the Monday of that day's week (for a test whose phone's clock is in another week). */
export function fixturePlan(week?: Date, tweak?: (c: ReturnType<typeof defaultCfg>) => void): string {
  const cfg = defaultCfg();
  if (week) cfg.settings.start = wkStart(iso(week));
  const lowerA = cfg.workouts.lowerA;
  if (!lowerA) throw new Error('starter plan has no lowerA');
  lowerA.name = MARK.workout;
  cfg.settings.className = MARK.className;
  // Like the plans made before body measurements became a choice: they keep them on.
  cfg.settings.track.body = true;
  // A step goal and its row, as the starter plan had them before nothing was filled in (28 Dec): the tests that tick a
  // habit or count the day's rows use it.
  cfg.settings.steps = 8000;
  cfg.settings.show.steps = true;
  cfg.habits = [{ k: 'steps', label: 'Daily steps', sub: 'Check your phone at the end of the day' }];
  for (const [d, blocks] of Object.entries(cfg.schedule))
    blocks.splice(1, 0, { id: `fx${d}`, s: '12:00', e: '12:30', label: MARK.block, kind: 'routine' });
  tweak?.(cfg);
  return JSON.stringify({
    app: 'plan-tracker',
    v: 1,
    exported: '2026-11-21',
    docs: { cfg: { t: 1, data: cfg } },
  });
}

/**
 * Puts documents (fixturePlan, fixtureLogs or ones made in a test) in the signed-in test account, through
 * the server as the app saves them, unless the account already has a plan. Call it before opening the app, which then
 * loads them as it does on any phone. `site` is for a test on another address than the usual one. True when it seeded.
 */
export async function seed(page: Page, text: string, site = ''): Promise<boolean> {
  const got = await page.request.get(`${site}/api/docs`, { headers: { Accept: 'application/json' } });
  if (!got.ok()) throw new Error(`seed: GET /api/docs ${got.status()}`);
  const { user, docs } = (await got.json()) as { user: string; docs: Record<string, unknown> };
  if (docs.cfg) return false;
  const file = JSON.parse(text) as { docs: Record<string, { data: unknown }> };
  for (const [name, doc] of Object.entries(file.docs)) {
    const r = await page.request.put(`${site}/api/docs/${name}`, {
      // From this site, as the app's own saves are (the server checks it).
      headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin', 'X-Slancio-Account': user },
      data: { base: 0, data: doc.data },
    });
    if (!r.ok()) throw new Error(`seed: PUT ${name} ${r.status()} ${await r.text()}`);
  }
  return true;
}

/**
 * The test account's documents with a month of logs ending yesterday (study with two made-up subjects, workouts, food, weigh-ins,
 * brisk minutes and measurements), for screens that need data. `today` is the browser's today, as YYYY-MM-DD.
 */
export function fixtureLogs(today: string, food: 'meals' | 'mfp' = 'meals'): string {
  const day = (n: number): string => {
    const [y = 0, m = 1, d = 1] = today.split('-').map(Number);
    const x = new Date(Date.UTC(y, m - 1, d + n));
    return x.toISOString().slice(0, 10);
  };
  const dow = (d: string): number => new Date(`${d}T12:00:00Z`).getUTCDay();
  const c = defaultCfg();
  const monday = day(-((dow(today) + 6) % 7));
  const [my = 0, mm = 1, md = 1] = monday.split('-').map(Number);
  c.settings.start = new Date(Date.UTC(my, mm - 1, md - 28)).toISOString().slice(0, 10);
  c.settings.subjects = ['Subject A', 'Subject B'];
  c.settings.examName = 'Practice Exam';
  c.settings.exam = day(60);
  c.settings.track.body = true;
  c.settings.track.food = food;
  // The step goal and its row, as the starter plan had them (fixturePlan).
  c.settings.steps = 8000;
  c.settings.show.steps = true;
  c.habits = [{ k: 'steps', label: 'Daily steps', sub: 'Check your phone at the end of the day' }];
  const months: Record<string, { t: number; data: Record<string, unknown> }> = {};
  const rot = ['lowerA', 'upper', 'lowerB'] as const;
  let g = 0;
  for (let i = 30; i >= 1; i--) {
    const d = day(-i),
      rec: Record<string, unknown> = {},
      ticks: Record<string, unknown> = {};
    for (const b of c.schedule[dow(d)] ?? []) {
      if (b.kind === 'study' && i % 5 !== 2)
        ticks[b.id] = { m: 45 + (i % 4) * 10, k: 'study', l: b.label, sub: i % 3 ? 'Subject A' : 'Subject B' };
      if (b.kind === 'gym' && i % 6 !== 1) {
        const id = rot[g++ % 3] ?? 'lowerA',
          w = c.workouts[id];
        const sets: Record<string, unknown[]> = {};
        for (const it of w?.items ?? [])
          sets[it.id] = [0, 1, 2].map(() => ({ w: 20 + Math.round((30 - i) / 3) * 2.5, r: 8 }));
        rec.gym = { choice: id, done: true, sets };
      }
    }
    if (Object.keys(ticks).length) rec.t = ticks;
    rec.food = [
      { n: 'Greek yoghurt', kcal: 180, p: 20 },
      { n: 'Lentil soup', kcal: 320, p: 18 + (i % 5) * 6 },
      ...(i % 2 ? [{ n: 'Tofu stir fry', kcal: 520, p: 34 }] : []),
    ];
    if ([1, 3, 5].includes(dow(d))) rec.w = Math.round((68.4 - (30 - i) * 0.04 + ((i * 7) % 5) * 0.1) * 10) / 10;
    rec.brisk = 15 + (i % 4) * 5;
    (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = rec;
  }
  const body = {
    t: 1,
    data: {
      meas: [
        { d: day(-28), waist: 74, hips: 98 },
        { d: day(-14), waist: 73.5, hips: 97.6 },
        { d: day(-1), waist: 72.8, hips: 97.4 },
      ],
      photos: [],
      bloods: [],
      checks: {},
    },
  };
  return JSON.stringify({
    app: 'plan-tracker',
    v: 1,
    exported: today,
    docs: { cfg: { t: 1, data: c }, body, ...months },
  });
}
