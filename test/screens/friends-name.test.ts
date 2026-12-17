// One name everywhere (owner, 15 Dec): changing your name in Settings → Your name changes the name Friends see too,
// with Undo. Made-up people only.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { renameAll } from '../../src/app/lib/rename.ts';
import { useDocs } from '../fixtures.ts';

const named = (first: string, last: string): void =>
  useDocs({}, (c) => {
    c.settings.name = first;
    c.settings.lastName = last;
  });
type Me = { handle: string; name: string } | null;
/** A Friends account as the tests need it: `me` changes as saves succeed. */
function friends(start: Me, answers: (true | string | 'hang')[] = [], o: { loaded?: boolean; loads?: Me } = {}) {
  const box = { me: start, loaded: o.loaded ?? true };
  const said: string[] = [];
  const saveProfile = vi.fn((h: string, n: string): Promise<true | string> => {
    const a = answers.length ? answers.shift() : true;
    if (a === 'hang') return new Promise(() => {});
    if (a === true) box.me = { handle: h, name: n };
    return Promise.resolve(a as true | string);
  });
  const deps = {
    saveProfile,
    me: () => box.me,
    loaded: () => box.loaded,
    load: vi.fn(async () => {
      if (o.loads !== undefined) {
        box.me = o.loads;
        box.loaded = true;
      }
    }),
    say: (m: string) => said.push(m),
    ms: 20,
  };
  return { deps, box, said, saveProfile };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('renameAll', () => {
  beforeEach(() => named('Alex', 'Lee'));

  it('saves the plan name and the Friends name together', async () => {
    const f = friends({ handle: 'alexlee', name: 'Alex Lee' });
    const r = await renameAll('Sam', 'Kerr', f.deps);
    expect([cfg().settings.name, cfg().settings.lastName]).toEqual(['Sam', 'Kerr']);
    expect(f.saveProfile).toHaveBeenCalledWith('alexlee', 'Sam Kerr');
    expect(r.friends).toBe('saved');
  });

  it('leaves Friends alone with no Friends profile, when it already matches, or when the name was not changed', async () => {
    const none = friends(null);
    expect((await renameAll('Sam', 'Kerr', none.deps)).friends).toBe('none');
    const same = friends({ handle: 'samk', name: 'Jo Park' });
    expect((await renameAll('Jo', 'Park', same.deps)).friends).toBe('none');
    expect(same.saveProfile).not.toHaveBeenCalled();
    // Saved unchanged: a Friends name chosen there ("Lexi") is never overwritten (review 3).
    const lexi = friends({ handle: 'alexlee', name: 'Lexi' });
    expect((await renameAll('Jo', 'Park', lexi.deps)).friends).toBe('none');
    expect(lexi.saveProfile).not.toHaveBeenCalled();
  });

  it('uses just the first name with no last name, and never sends an empty or blank-only name', async () => {
    const f = friends({ handle: 'alexlee', name: 'Alex Lee' });
    await renameAll('Sam', '', f.deps);
    expect(f.saveProfile).toHaveBeenCalledWith('alexlee', 'Sam');
    const e = friends({ handle: 'alexlee', name: 'Sam' });
    expect((await renameAll('', '', e.deps)).friends).toBe('none');
    expect((await renameAll('ㅤ', '', e.deps)).friends).toBe('none');
    expect(e.saveProfile).not.toHaveBeenCalled();
  });

  it('asks Friends first when it has not answered yet, and says so when it still can’t (review 4)', async () => {
    const later = friends(null, [], { loaded: false, loads: { handle: 'alexlee', name: 'Alex Lee' } });
    expect((await renameAll('Sam', 'Kerr', later.deps)).friends).toBe('saved');
    expect(later.deps.load).toHaveBeenCalled();
    named('Alex', 'Lee');
    const off = friends(null, [], { loaded: false });
    expect((await renameAll('Sam', 'Kerr', off.deps)).friends).toBe('Friends name not changed: no connection');
  });

  it("keeps the plan name when Friends can't be saved, and says why, never with an empty reason (review 6, 7)", async () => {
    const f = friends({ handle: 'alexlee', name: 'Alex Lee' }, ['Too many tries. Wait a minute', '', 'hang']);
    expect((await renameAll('Sam', 'Kerr', f.deps)).friends).toBe(
      'Friends name not changed: Too many tries. Wait a minute',
    );
    expect(cfg().settings.name).toBe('Sam');
    expect((await renameAll('Jo', 'Park', f.deps)).friends).toBe('Friends name not changed');
    expect((await renameAll('Ash', 'Bell', f.deps)).friends).toBe('Friends name not changed: no connection');
  });

  it('Undo puts both names back', async () => {
    const f = friends({ handle: 'alexlee', name: 'Alex Lee' });
    const r = await renameAll('Sam', 'Kerr', f.deps);
    expect(r.undo()).toBeUndefined();
    await flush();
    expect([cfg().settings.name, cfg().settings.lastName]).toEqual(['Alex', 'Lee']);
    expect(f.box.me).toEqual({ handle: 'alexlee', name: 'Alex Lee' });
    expect(f.said).toEqual([]);
  });

  it('Undo keeps a handle changed in between, and leaves a Friends name changed in between (review 1)', async () => {
    const f = friends({ handle: 'alexlee', name: 'Alex Lee' });
    const r = await renameAll('Sam', 'Kerr', f.deps);
    f.box.me = { handle: 'samk', name: 'Sam Kerr' };
    r.undo();
    await flush();
    expect(f.saveProfile).toHaveBeenLastCalledWith('samk', 'Alex Lee');
    named('Alex', 'Lee');
    const g = friends({ handle: 'alexlee', name: 'Alex Lee' });
    const r2 = await renameAll('Sam', 'Kerr', g.deps);
    g.box.me = { handle: 'alexlee', name: 'Sammy' };
    r2.undo();
    await flush();
    expect(g.saveProfile).toHaveBeenCalledTimes(1);
    expect(cfg().settings.name).toBe('Alex');
  });

  it("says when the Friends name couldn't be put back (review 2)", async () => {
    const f = friends({ handle: 'alexlee', name: 'Alex Lee' }, [true, 'No connection']);
    const r = await renameAll('Sam', 'Kerr', f.deps);
    r.undo();
    await flush();
    expect(f.said).toEqual(['Friends name not put back: No connection']);
  });

  it("Undo doesn't overwrite a name changed again since", async () => {
    const f = friends({ handle: 'alexlee', name: 'Alex Lee' });
    const r = await renameAll('Sam', 'Kerr', f.deps);
    await renameAll('Jo', 'Park', f.deps);
    expect(r.undo()).toBe("It has changed since, so it wasn't put back");
    expect(cfg().settings.name).toBe('Jo');
  });
});
