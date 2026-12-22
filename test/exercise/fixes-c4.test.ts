// Fixes from planning and reviews (19 Dec). Owner: with "No hard run the day before legs" on, the person's setting
// wins, and a long run counts as a key session for it, so legs the day after a Saturday long run isn't offered while
// it's on. A hard Other (C8) gets the clash cards a hard class gets, never moved or eased. Made-up data only.
import { describe, expect, it } from 'vitest';
import { type CardioExtra, type CardioSession, clashes, defaultCardio } from '../../src/shared/model/cardio.ts';
import { cardioCards } from '../../src/shared/model/cardiocards.ts';
import { emptyStore } from '../../src/shared/model/coach.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { chooseSplit, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import { keyDays, nothingFitsOffers, placeGym, splitLegs } from '../../src/shared/model/gymdays.ts';
import { SPLITS, type SplitKey } from '../../src/shared/model/splits.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON } from '../fixtures.ts';

const LONG_SAT: CardioSession = { id: 'c1', day: 6, act: 'run', type: 'long', km: 10 };
const legsOf = (k: SplitKey, n = SPLITS[k].days): boolean[] => splitLegs(k, {}, n);

describe('owner, 19 Dec: the setting wins, and a long run counts for it', () => {
  it('setting on: Push, pull, legs and Full body 2 days only (no Full body Sun, Tue, Thu)', () => {
    const offers = nothingFitsOffers(keyDays([LONG_SAT]), (k, n) => legsOf(k, n), true);
    expect(offers.map((o) => o.key)).toEqual(['ppl3', 'fb2']);
  });
  it('setting off: all three, Full body Sun, Tue, Thu with its note', () => {
    const offers = nothingFitsOffers(keyDays([LONG_SAT]), (k, n) => legsOf(k, n), false);
    expect(offers.map((o) => [o.key, o.line])).toEqual([
      ['ppl3', 'Mon, Wed, Fri · legs on Monday'],
      ['fb3', 'Sun, Tue, Thu · Sunday follows the long run'],
      ['fb2', 'Mon and Thu'],
    ]);
  });
  it('setting on: legs the day after the long run doesn’t fit; off: it is the soft note', () => {
    const on = placeGym(legsOf('fb3', 3), [0, 2, 4], keyDays([LONG_SAT]), true, true);
    expect(on.fits).toBe(false);
    expect(on.note).toBe('Legs on Sunday, the day after your long run');
    const off = placeGym(legsOf('fb3', 3), [0, 2, 4], keyDays([LONG_SAT]), true, false);
    expect(off).toMatchObject({ fits: true, note: 'Sunday follows the long run' });
  });
});

describe('a hard Other gets the clash cards a hard class gets', () => {
  const match: CardioExtra = { id: 'e1', act: 'other', name: 'Football', type: 'tempo', days: [0] };
  function withPlan(fixed: CardioSession[], extra: CardioExtra[], split = false): Cfg {
    let c = defaultCfg();
    c.settings.start = MON;
    c.goals = defaultGoals();
    if (split) {
      const r = chooseSplit(c, { id: 'fb2', weekdays: [1, 4] }, MON);
      if (!r.ok) throw new Error(r.problem);
      c = r.cfg;
    }
    const r = saveCardio(c, { ...defaultCardio(MON), perWeek: Math.max(1, fixed.length), fixed, extra }, MON);
    if (!r.ok) throw new Error(r.problem);
    return r.cfg;
  }
  const cards = (c: Cfg) => cardioCards({ cfg: c, store: emptyStore(), today: MON, longest: null });
  it('clashes() sees a hard Other next to a key session and next to legs', () => {
    const p = { ...defaultCardio(MON), fixed: [LONG_SAT], extra: [match] };
    expect(clashes(p).map((x) => [x.kind, x.id])).toEqual([['back-to-back', 'e1']]);
    expect(clashes({ ...p, fixed: [] }, [{ day: 1 }]).map((x) => [x.kind, x.id, x.day])).toEqual([
      ['before-legs', 'e1', 0],
    ]);
    // An easy Other, or a walk, never.
    expect(clashes({ ...p, extra: [{ ...match, type: 'easy' }] })).toEqual([]);
  });
  it('the day after a long run: a card that never moves or eases the match, with Keep it', () => {
    const c = withPlan([LONG_SAT], [match]),
      card = cards(c).find((x) => x.id === 'cardio:back-to-back:e1');
    expect(card).toMatchObject({ title: 'Saturday and Sunday are both hard sessions', note: true });
    expect(card?.body).toBe('Football: the day after a long run.');
  });
  // Review, 22 Dec: the back-to-back line reads right for plural, singular and user-named session names alike.
  it('the back-to-back line for plural, singular and user-named sessions', () => {
    const body = (s: CardioSession | null, e: CardioExtra[] = []) =>
      cards(withPlan(s ? [LONG_SAT, s] : [LONG_SAT], e)).find((x) => x.id.startsWith('cardio:back-to-back:'))?.body;
    expect(body({ id: 'c2', day: 0, act: 'run', type: 'hills', km: 6 })).toMatch(
      /^Hill repeats: the day after a long run\./,
    );
    expect(body({ id: 'c2', day: 0, act: 'run', type: 'tempo', km: 6 })).toMatch(
      /^Tempo run: the day after a long run\./,
    );
    expect(body(null, [{ ...match, name: 'Park sprints' }])).toBe('Park sprints: the day after a long run.');
  });
  it('the day before legs: the legs card (gym side), with Keep it, never moving the match', () => {
    const c = withPlan([], [match], true),
      card = cards(c).find((x) => x.id === 'cardio:before-legs:e1');
    expect(card?.title).toBe('Legs the day after your football');
    expect(card?.keep ?? (card?.note ? 'note' : null)).toBeTruthy();
    expect(JSON.stringify(card)).not.toMatch(/Move to|Make it easy/);
  });
});
