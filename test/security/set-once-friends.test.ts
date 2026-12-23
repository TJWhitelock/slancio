// Security B-04: one name everywhere, set once (owner, 15 and 16 Dec). Once the plan holds a name, the name Friends see
// is that one, whatever a request to Friends sends: nobody can change it by hand, to another member's name or any
// other. A plan with no name yet (a new person choosing a username before their plan is saved, or a plan from before
// set-up asked) keeps the name typed for Friends, as the app allows. Made-up people only.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FMT } from '../../src/shared/model/carry.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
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
  const r = await call('/api/docs/cfg', {
    method: 'PUT',
    jwt: kim,
    body: JSON.stringify({ t: Date.now(), data: c, fmt: FMT }),
  });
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
