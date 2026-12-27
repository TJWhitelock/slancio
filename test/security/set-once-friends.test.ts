// Security B-04: one name everywhere, set once (owner, 15 and 16 Dec). Once the plan holds a name, the name Friends see
// is that one, whatever a request to Friends sends: nobody can change it by hand, to another member's name or any
// other. A plan with no name yet (a new person choosing a username before their plan is saved, or a plan from before
// set-up asked) keeps the name typed for Friends, as the app allows. Made-up people only.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { _resetGenTableForTest } from '../../src/worker/gen.ts';
import { _resetOneOffsForTest } from '../../src/worker/oneoff.ts';
import { call, setUpServerTests, sqlite, token } from '../harness.ts';

setUpServerTests();
let kim = '';
beforeAll(async () => {
  kim = await token({ email: 'kim@example.com' });
});
beforeEach(() => {
  for (const t of ['docs', 'profiles', 'held_handles']) sqlite.exec(`DELETE FROM ${t}`);
});
const savePlan = async (s: Record<string, unknown>) => {
  const c = cleanCfg(defaultCfg()) as unknown as { settings: Record<string, unknown> };
  c.settings.start = '2026-11-16';
  for (const [k, v] of Object.entries(s)) {
    if (v === undefined) delete c.settings[k];
    else c.settings[k] = v;
  }
  const got = await call('/api/docs', { jwt: kim });
  const base = (JSON.parse(got.text) as { docs: { cfg?: { t: number } } }).docs.cfg?.t ?? 0;
  const r = await call('/api/docs/cfg', { method: 'PUT', jwt: kim, body: JSON.stringify({ data: c, base }) });
  expect(r.status).toBe(200);
};
const setMe = (handle: string, name: string) =>
  call('/api/social/me', { method: 'PUT', jwt: kim, body: JSON.stringify({ handle, name }) });
const shown = () =>
  (sqlite.prepare("SELECT name FROM profiles WHERE user = 'kim@example.com'").get() as { name: string }).name;

describe('the Friends name is the plan’s name, set once', () => {
  it('a profile made after the plan has a name takes the plan’s name, not the one sent', async () => {
    await savePlan({ name: 'Kim', lastName: 'Lee' });
    const r = await setMe('kimlee', 'Sam Other');
    expect(r.status).toBe(200);
    expect(shown()).toBe('Kim Lee');
    expect(r.text).not.toContain('Sam Other');
  });
  it('a request sent by hand can’t change it afterwards, the handle still can', async () => {
    await savePlan({ name: 'Kim', lastName: 'Lee' });
    expect((await setMe('kimlee', 'Kim Lee')).status).toBe(200);
    const r = await setMe('kimlee2', 'Alex Fox');
    expect(r.status).toBe(200);
    expect(shown()).toBe('Kim Lee');
    expect((JSON.parse(r.text) as { me: { handle: string; name: string } }).me).toMatchObject({
      handle: 'kimlee2',
      name: 'Kim Lee',
    });
  });
  it('a profile made before the plan’s name (set-up) follows the plan once it is saved', async () => {
    expect((await setMe('kimlee', 'Kim Lee')).status).toBe(200);
    expect(shown()).toBe('Kim Lee');
    await savePlan({ name: 'Kim', lastName: 'Lee' });
    expect((await setMe('kimlee', 'Someone Else')).status).toBe(200);
    expect(shown()).toBe('Kim Lee');
  });
  it('an older plan with a first name only keeps the full name Friends already shows', async () => {
    expect((await setMe('kimlee', 'Kim Lee')).status).toBe(200);
    await savePlan({ name: 'Kim', lastName: undefined });
    expect((await setMe('kimlee', 'Kim Fox')).status).toBe(200);
    expect(shown()).toBe('Kim Lee');
  });
  it('with no name in the plan, the name typed for Friends is kept, as the app allows', async () => {
    await savePlan({ name: undefined, lastName: undefined });
    expect((await setMe('kimlee', 'Kim')).status).toBe(200);
    expect(shown()).toBe('Kim');
  });
  it('a bad name is still refused', async () => {
    await savePlan({ name: 'Kim', lastName: 'Lee' });
    expect((await setMe('kimlee', 'kim@example.com')).status).toBe(400);
  });
});

describe('the one-off sweep puts Friends names already stored right', () => {
  const profile = (user: string, handle: string, name: string, until: number | null = null) =>
    sqlite
      .prepare('INSERT INTO profiles (user, handle, name, fold, created, until) VALUES (?, ?, ?, ?, 1, ?)')
      .run(user, handle, name, name.toLowerCase(), until);
  const plan = (user: string, s: Record<string, unknown>) => {
    const c = cleanCfg(defaultCfg()) as unknown as { settings: Record<string, unknown> };
    Object.assign(c.settings, s);
    sqlite.prepare("INSERT INTO docs (user, name, t, data) VALUES (?, 'cfg', 3, ?)").run(user, JSON.stringify(c));
  };
  const row = (user: string) => sqlite.prepare('SELECT name, fold FROM profiles WHERE user = ?').get(user);
  it('a Friends name that differs from the plan’s takes the plan’s, once, without the person signing in', async () => {
    plan('kim@example.com', { name: 'Kim', lastName: 'Lee' });
    profile('kim@example.com', 'kimlee', 'Sam Other');
    plan('jo@example.com', { name: 'Jo' });
    profile('jo@example.com', 'jo', 'Jo Fox'); // an older plan with a first name only: kept
    plan('lee@example.com', { name: '' });
    profile('lee@example.com', 'lee', 'Lee Typed'); // no name in the plan: kept
    plan('max@example.com', { name: 'Max' });
    profile('max@example.com', 'max', 'Someone', 5); // hidden by an old delete: left for the scheduled run
    sqlite.exec('DELETE FROM oneoff');
    _resetGenTableForTest();
    _resetOneOffsForTest();
    await call('/api/docs', { jwt: kim });
    expect(row('kim@example.com')).toEqual({ name: 'Kim Lee', fold: 'kim lee' });
    expect(row('jo@example.com')).toEqual({ name: 'Jo Fox', fold: 'jo fox' });
    expect(row('lee@example.com')).toEqual({ name: 'Lee Typed', fold: 'lee typed' });
    expect(row('max@example.com')).toEqual({ name: 'Someone', fold: 'someone' });
    // Runs once: a name changed by hand in the database afterwards is not swept again.
    sqlite.exec("UPDATE profiles SET name = 'Other', fold = 'other' WHERE user = 'kim@example.com'");
    _resetGenTableForTest();
    _resetOneOffsForTest();
    await call('/api/docs', { jwt: kim });
    expect(row('kim@example.com')).toEqual({ name: 'Other', fold: 'other' });
  });
});
