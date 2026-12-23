// One name everywhere (owner, 15 Dec): giving your name in Settings → Your name gives Friends the same name. The name
// is set once (owner, 16 Dec), so only a plan with none gives one there, with no Undo. Made-up people only.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { renameAll } from '../../src/app/lib/rename.ts';
import { useDocs } from '../fixtures.ts';

/** A plan made before About you asked a name. */
const unnamed = (): void => useDocs();
type Me = { handle: string; name: string } | null;
/** A Friends account as the tests need it: `me` changes as saves succeed. */
function friends(start: Me, answers: (true | string | 'hang')[] = [], o: { loaded?: boolean; loads?: Me } = {}) {
  const box = { me: start, loaded: o.loaded ?? true };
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
    ms: 20,
  };
  return { deps, box, saveProfile };
}

describe('renameAll', () => {
  beforeEach(() => unnamed());

  it('saves the plan name and the Friends name together', async () => {
    const f = friends({ handle: 'alexlee', name: 'Alex Lee' });
    const r = await renameAll('Sam', 'Kerr', f.deps);
    expect([cfg().settings.name, cfg().settings.lastName]).toEqual(['Sam', 'Kerr']);
    expect(f.saveProfile).toHaveBeenCalledWith('alexlee', 'Sam Kerr');
    expect(r.friends).toBe('saved');
  });

  it('leaves Friends alone with no Friends profile, or when it already matches', async () => {
    const none = friends(null);
    expect((await renameAll('Sam', 'Kerr', none.deps)).friends).toBe('none');
    unnamed();
    const same = friends({ handle: 'samk', name: 'Jo Park' });
    expect((await renameAll('Jo', 'Park', same.deps)).friends).toBe('none');
    expect(same.saveProfile).not.toHaveBeenCalled();
  });

  it('uses just the first name with no last name, and never sends an empty or blank-only name', async () => {
    const f = friends({ handle: 'alexlee', name: 'Alex Lee' });
    await renameAll('Sam', '', f.deps);
    expect(f.saveProfile).toHaveBeenCalledWith('alexlee', 'Sam');
    unnamed();
    const e = friends({ handle: 'alexlee', name: 'Sam' });
    expect((await renameAll('', '', e.deps)).friends).toBe('none');
    expect((await renameAll('ㅤ', '', e.deps)).friends).toBe('none');
    expect(e.saveProfile).not.toHaveBeenCalled();
  });

  it('asks Friends first when it has not answered yet, and says so when it still can’t (review 4)', async () => {
    const later = friends(null, [], { loaded: false, loads: { handle: 'alexlee', name: 'Alex Lee' } });
    expect((await renameAll('Sam', 'Kerr', later.deps)).friends).toBe('saved');
    expect(later.deps.load).toHaveBeenCalled();
    unnamed();
    const off = friends(null, [], { loaded: false });
    expect((await renameAll('Sam', 'Kerr', off.deps)).friends).toBe('Friends name not changed: no connection');
  });

  it("keeps the plan name when Friends can't be saved, and says why, never with an empty reason (review 6, 7)", async () => {
    const f = friends({ handle: 'alexlee', name: 'Alex Lee' }, ['Too many tries. Wait a minute', '', 'hang']);
    expect((await renameAll('Sam', 'Kerr', f.deps)).friends).toBe(
      'Friends name not changed: Too many tries. Wait a minute',
    );
    expect(cfg().settings.name).toBe('Sam');
    unnamed();
    expect((await renameAll('Jo', 'Park', f.deps)).friends).toBe('Friends name not changed');
    unnamed();
    expect((await renameAll('Ash', 'Bell', f.deps)).friends).toBe('Friends name not changed: no connection');
  });

  it('is set once: a name already given is not changed, on the plan or on Friends', async () => {
    const f = friends({ handle: 'alexlee', name: 'Alex Lee' });
    await renameAll('Sam', 'Kerr', f.deps);
    const r = await renameAll('Jo', 'Park', f.deps);
    expect(r.friends).toBe('none');
    expect([cfg().settings.name, cfg().settings.lastName]).toEqual(['Sam', 'Kerr']);
    expect(f.saveProfile).toHaveBeenCalledTimes(1);
  });
});
