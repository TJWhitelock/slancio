// Phase L5 review r1 #14: an app from before study plans, still cached on a phone, must not drop the stored plans
// when it saves the plan. Since the L4-L6 integration the app says what it knows with a format number (`fmt`, carry.ts);
// L5's own marker `plans: 1` is still read, as format 5. Made-up data only.
import { beforeAll, describe, expect, it } from 'vitest';
import { iso } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { type StudyPlan, studyPlansOf, withStudyPlans } from '../../src/shared/model/studyplans.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { call, setUpServerTests, token } from '../harness.ts';
import { viewOn } from '../../src/shared/model/history.ts';

setUpServerTests();
let jwt = '';
beforeAll(async () => {
  jwt = await token();
});
const plans: StudyPlan[] = [
  { id: 'pe', name: 'Practice Exam', shade: 0, target: 'weekly', week: 300, days: [0, 0, 0, 0, 0, 0, 0], exams: [] },
  { id: 'sp', name: 'Spanish', shade: 1, target: 'daily', week: 0, days: [20, 20, 20, 20, 20, 20, 20], exams: [] },
];
const put = async (data: Cfg, extra: Record<string, unknown>) =>
  call('/api/docs/cfg', { method: 'PUT', jwt, body: JSON.stringify({ t: Date.now(), data, ...extra }) });
const stored = async (): Promise<Cfg> =>
  (JSON.parse((await call('/api/docs', { jwt })).text) as { docs: { cfg: { data: Cfg } } }).docs.cfg.data;

describe('a save from an app that knows no study plans', () => {
  it('keeps the stored plans (the old app’s own changes are its own); a save that knows them is taken as sent', async () => {
    const base = defaultCfg();
    base.settings.start = '2026-11-02';
    const withPlans: Cfg = { ...base, settings: withStudyPlans(base.settings, plans, iso(new Date())) };
    let r = await put(withPlans, { base: 0, plans: 1 });
    expect(r.status).toBe(200);
    let t = (JSON.parse(r.text) as { t: number }).t;
    // The old app's copy: no plans (its own checks dropped them), a lift target changed.
    const old = structuredClone(base);
    old.settings.lifts = 4;
    r = await put(old, { base: t });
    expect(r.status).toBe(200);
    t = (JSON.parse(r.text) as { t: number }).t;
    const after = await stored();
    expect(studyPlansOf(after.settings).map((p) => p.id)).toEqual(['pe', 'sp']);
    expect(viewOn(after, iso(new Date())).settings.lifts).toBe(4);
    // Only `plans: 1` says the app knows the plans: anything else is treated as an app that doesn't (L5 r2 #7).
    r = await put(base, { base: t, plans: '0' });
    expect(r.status).toBe(200);
    t = (JSON.parse(r.text) as { t: number }).t;
    expect(studyPlansOf((await stored()).settings).map((p) => p.id)).toEqual(['pe', 'sp']);
    // The current app removing the plans' storage is taken as it is (it never does, but nothing is guessed).
    r = await put(base, { base: t, plans: 1 });
    expect(r.status).toBe(200);
    expect((await stored()).settings.studyPlans).toBeUndefined();
  });
});
