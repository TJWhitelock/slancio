// Phase K, the split recommender: answers in, a recommended split with a one-sentence reason, and every split card.
// Since Phase L4 the splits are the prebuilt ones of splits.ts (2 to 6 days, PPL 3 and 6 and a five-day mix
// included), so every card is ready to use.
// Made-up answers only.
import { EXERCISES } from '../../src/shared/model/library.ts';
import { describe, expect, it } from 'vitest';
import { buildSplit, SPLITS } from '../../src/shared/model/splits.ts';
import {
  SPLIT_IDS,
  alternatives,
  choose,
  cleanAnswers,
  recommend,
  type Answers,
  type SplitId,
} from '../../src/app/lib/trainer.ts';

const base: Answers = { days: 3, length: 45, level: 'some', aim: 'general', place: 'gym', avoid: [] };
const A = (o: Partial<Answers>): Answers => ({ ...base, ...o });
function freeze<T>(o: T): T {
  if (o && typeof o === 'object') {
    for (const v of Object.values(o)) freeze(v);
    Object.freeze(o);
  }
  return o;
}

describe('the recommendation', () => {
  // days → [new, back, some, experienced]: splits.ts splitForDays (research §1.6; new lifters keep Full body 3; back
  // after a break or 65+ picks as "some" does, with fewer sets).
  const TABLE: Record<number, [SplitId, SplitId, SplitId, SplitId]> = {
    2: ['fb2', 'fb2', 'fb2', 'fb2'],
    3: ['fb3', 'fb3', 'fb3', 'fb3'],
    4: ['fb3', 'ul4', 'ul4', 'ul4'],
    5: ['fb3', 'ulppl5', 'ulppl5', 'ulppl5'],
    6: ['fb3', 'ppl6', 'ppl6', 'ppl6'],
  };
  for (const [days, picks] of Object.entries(TABLE))
    (['new', 'back', 'some', 'experienced'] as const).forEach((level, i) => {
      it(`${days} days, ${level}: ${picks[i]}`, () => {
        expect(recommend(A({ days: Number(days), level })).pick).toBe(picks[i]);
      });
    });
  it('the same for every aim, place and length (they change the notes, not the split)', () => {
    for (const aim of ['strength', 'muscle', 'general'] as const)
      for (const place of ['gym', 'home'] as const)
        for (const length of [30, 45, 60] as const)
          expect(recommend(A({ days: 4, aim, place, length })).pick).toBe('ul4');
  });
  it('the alternatives are the other splits for the same days: PPL 3 beside Full body 3', () => {
    expect(recommend(A({ days: 3 })).alts).toEqual(['ulfb3', 'ppl3']);
    expect(recommend(A({ days: 4 })).alts).toEqual([]);
    expect(recommend(A({ days: 6 })).alts).toEqual([]);
    // New to lifting with four days: Full body 3 first, Upper/lower 4 as the four-day alternative.
    expect(recommend(A({ days: 4, level: 'new' })).alts).toEqual(['ul4']);
  });
  it('days the split doesn’t use become walking or cardio days', () => {
    expect(recommend(A({ days: 5 })).extra).toBe(0);
    expect(recommend(A({ days: 6 })).extra).toBe(0);
    expect(recommend(A({ days: 6, level: 'new' })).extra).toBe(3);
    expect(recommend(A({ days: 3 })).extra).toBe(0);
    const notes = recommend(A({ days: 6, level: 'new' })).cards.find((c) => c.id === 'fb3')?.notes ?? [];
    expect(notes).toContain('Plus three days of brisk walking or cardio.');
    expect(recommend(A({ days: 5 })).cards.find((c) => c.id === 'ul4')?.notes).toContain(
      'Plus one day of brisk walking or cardio.',
    );
  });
  it('gives one sentence of reason that names the days', () => {
    for (let days = 2; days <= 6; days++)
      for (const level of ['new', 'back', 'some', 'experienced'] as const) {
        const r = recommend(A({ days, level }));
        expect(r.reason).toMatch(/^[A-Z].*\.$/);
        expect(r.reason.slice(0, -1)).not.toMatch(/[.!?]\s/);
        expect(r.reason).toContain(`${['', '', 'two', 'three', 'four', 'five', 'six'][days]} days`);
        expect(r.reason).toContain(SPLITS[r.pick as Exclude<SplitId, 'own'>].name.replace(/, \d days?$/, ''));
      }
  });
  it('reads naturally: "You’re new to lifting, so…", "the other days suit…", and numbers of days in words', () => {
    expect(recommend(A({ days: 5, level: 'new' })).reason).toBe(
      "You're new to lifting, so Full body is plenty to start with on five days a week, and the other two days suit " +
        'walking or cardio.',
    );
    expect(recommend(A({ days: 5 })).reason).toBe(
      'With five days a week and some experience, Upper/lower and push, pull, legs works each muscle twice a week ' +
        'over five focused sessions.',
    );
    for (let days = 2; days <= 6; days++)
      for (const level of ['new', 'back', 'some', 'experienced'] as const)
        for (const c of recommend(A({ days, level })).cards) expect(c.notes.join(' ')).not.toMatch(/Plus \d/);
  });
  it('is deterministic and never changes the answers', () => {
    const a = freeze(A({ days: 5, avoid: ['lat pulldown'] }));
    expect(recommend(a)).toEqual(recommend(structuredClone(a)));
    expect(() => choose(a, 'ppl3')).not.toThrow();
  });
});

describe('the split cards', () => {
  it('every prebuilt split and "Your own", in order, with the spec’s words', () => {
    const r = recommend(base);
    expect(r.cards.map((c) => c.id)).toEqual(['fb1', 'fb2', 'fb3', 'ulfb3', 'ppl3', 'ul4', 'ulppl5', 'ppl6', 'own']);
    expect(SPLIT_IDS).toEqual(['fb1', 'fb2', 'fb3', 'ulfb3', 'ppl3', 'ul4', 'ulppl5', 'ppl6', 'own']);
    const by = Object.fromEntries(r.cards.map((c) => [c.id, c]));
    expect(by.fb2).toMatchObject({
      name: 'Full body, 2 days',
      days: 2,
      ifSkip: 'Costs little',
      perMuscle: 'Twice a week',
    });
    expect(by.fb3).toMatchObject({
      name: 'Full body, 3 days',
      days: 3,
      ifSkip: 'Costs little; every muscle comes round again soon',
      perMuscle: 'Three times a week',
    });
    expect(by.ul4).toMatchObject({ name: 'Upper/lower, 4 days', days: 4, ifSkip: 'That half waits a few days' });
    expect(by.ppl3).toMatchObject({
      name: 'Push, pull, legs, 3 days',
      days: 3,
      ifSkip: 'That group waits until next week',
      perMuscle: 'Once a week',
    });
    expect(by.ulppl5).toMatchObject({ days: 5, ifSkip: 'One session waits', perMuscle: 'Twice a week' });
    expect(by.ppl6).toMatchObject({
      name: 'Push, pull, legs, 6 days',
      days: 6,
      ifSkip: 'Each muscle still has its other session',
    });
    expect(by.own).toMatchObject({
      name: 'Your own',
      days: 3,
      ifSkip: 'Depends on your workouts',
      suits: 'Anyone',
      sessions: [],
    });
    for (const c of r.cards) expect(c.suits.length).toBeGreaterThan(0);
  });
  it('every prebuilt split is ready: its sessions, length and weekdays as splits.ts builds it for the answers', () => {
    for (const place of ['gym', 'home'] as const)
      for (const aim of ['strength', 'muscle', 'general'] as const) {
        const a = A({ place, aim, level: 'experienced' });
        for (const c of recommend(a).cards) {
          if (c.id === 'own') continue;
          const b = buildSplit(c.id, { aim, level: 'experienced', place });
          expect(c.sessions).toEqual(b?.order.map((k) => b.workouts[k]?.name));
          expect(c.weekdays).toEqual(SPLITS[c.id].weekdays);
          expect(c.sessions).toHaveLength(SPLITS[c.id].sessions.length);
          expect(c.sessionMins).toBeGreaterThanOrEqual(30);
          expect(c.sessionMins % 5).toBe(0);
          // Phase K's "no ready-made programme" is gone: every split has its sessions.
          expect(c.notes.join(' ')).not.toMatch(/ready-made/i);
        }
      }
    const by = Object.fromEntries(recommend(base).cards.map((c) => [c.id, c]));
    expect(by.ppl3?.sessions).toEqual(['Push', 'Pull', 'Legs']);
    expect(by.ul4?.sessions).toEqual(['Upper A', 'Lower A', 'Upper B', 'Lower B']);
  });
  it('no longer says "Home uses dumbbells and a bench" (home-kit plan: the kit is asked, and gap lines say what it lacks)', () => {
    const home = recommend(A({ days: 4, place: 'home' })).cards.find((c) => c.id === 'ul4');
    expect(home?.notes.join(' ')).not.toMatch(/Home uses|pull-up bar/);
    const gym = recommend(A({ days: 4 })).cards.find((c) => c.id === 'ul4');
    expect(gym?.notes.join(' ')).not.toMatch(/Home uses/);
  });
  it('lists exercises to avoid in each split, with a swap that works the same muscles when there is one', () => {
    const r = recommend(A({ avoid: ['lat pulldown'] }));
    expect(r.cards.find((c) => c.id === 'fb3')?.avoid).toEqual([{ n: 'Lat pulldown', swap: 'Assisted pull-up' }]);
    // Every squat matches "squat"; the leg press is the squat pattern without the word.
    const sq = recommend(A({ avoid: ['Squat'] })).cards.find((c) => c.id === 'fb3')?.avoid ?? [];
    expect(sq.find((x) => x.n === 'Back squat')).toEqual({ n: 'Back squat', swap: 'Leg press' });
    // With nothing left in the pattern, no swap.
    const all = recommend(A({ avoid: ['squat', 'leg press'] })).cards.find((c) => c.id === 'fb3')?.avoid ?? [];
    expect(all.find((x) => x.n === 'Back squat')).toEqual({ n: 'Back squat', swap: null });
  });
  it('at home, swaps come from home exercises sharing a slot, and the card says when there is none', () => {
    const r = recommend(
      A({ days: 4, place: 'home', avoid: ['one-arm', 'dumbbell romanian deadlift', 'overhead press'] }),
    );
    const ul4 = r.cards.find((c) => c.id === 'ul4');
    expect(ul4?.avoid).toEqual(
      expect.arrayContaining([
        { n: 'One-arm dumbbell row (per arm)', swap: 'Chest-supported dumbbell row' },
        { n: 'Dumbbell Romanian deadlift', swap: 'Dumbbell single-leg Romanian deadlift (per leg)' },
      ]),
    );
    expect(ul4?.avoid.filter((x) => !x.swap).map((x) => x.n)).toEqual(['Seated dumbbell overhead press']);
    expect(ul4?.notes).toContain(
      'At home the app has no swap yet for Seated dumbbell overhead press, so leave it out.',
    );
    // In the gym, no such note.
    const gym = recommend(A({ days: 4, avoid: ['lat pulldown'] })).cards.find((c) => c.id === 'ul4');
    expect(gym?.notes.join(' ')).not.toMatch(/At home/);
  });
});

describe('choosing a split', () => {
  it('the recommended one: no note', () => {
    expect(choose(base, 'fb3')).toMatchObject({ recommended: true, note: null });
    expect(choose(A({ days: 6, level: 'experienced' }), 'ppl6')).toMatchObject({ recommended: true, note: null });
  });
  it('another one is allowed, with an honest note', () => {
    const p3 = choose(base, 'ppl3');
    expect(p3.recommended).toBe(false);
    expect(p3.card.id).toBe('ppl3');
    expect(p3.note).toMatch(/once a week/);
    // Facts, never a ranking (16 Dec): another split is named only for a strength aim, where it's the evidence.
    expect(p3.note).not.toMatch(/Full body|better|best/);
    expect(choose(A({ aim: 'strength' }), 'ppl3').note).toMatch(
      /Strength programmes usually practise each lift more than once a week\.$/,
    );
    expect(p3.note).not.toMatch(/ready-made/i);
    expect(choose(A({ days: 4 }), 'ppl6').note).toMatch(/six days and you have four/);
    expect(choose(A({ level: 'new', days: 6 }), 'ppl6').note).toMatch(/new/);
    expect(choose(A({ days: 4 }), 'fb2').note).toMatch(/two of your four days/);
    expect(choose(A({ level: 'new', days: 4 }), 'ul4').note).toMatch(/some experience/);
    expect(choose(A({ level: 'new', days: 5 }), 'ulppl5').note).toMatch(/some experience/);
    expect(choose(base, 'own').note).toMatch(/You choose the workouts/);
    expect(choose(A({ days: 6, level: 'experienced' }), 'ul4').note).toBe(
      'Upper/lower uses four of your six days, which still meets the NHS guidance; the other days suit walking or cardio.',
    );
  });
  it('a one-day split never says it meets the NHS guidance (two strength days a week; final review M1)', () => {
    for (let days = 2; days <= 6; days++) {
      const note = choose(A({ days }), 'fb1').note ?? '';
      expect(note).not.toMatch(/NHS/);
      expect(note).toMatch(/ uses one of your [a-z]+ days; the other days suit walking or cardio\./);
    }
    expect(choose(A({ days: 4 }), 'fb2').note).toMatch(/two of your four days, which still meets the NHS guidance/);
  });
  it('one style everywhere: straight apostrophes, as the app’s own copy, and numbers in words', () => {
    for (let days = 2; days <= 6; days++)
      for (const level of ['new', 'back', 'some', 'experienced'] as const)
        for (const place of ['gym', 'home'] as const) {
          const a = A({ days, level, place, avoid: ['lunge', 'overhead'] }),
            r = recommend(a),
            texts = [r.reason, ...r.cards.flatMap((c) => c.notes), ...SPLIT_IDS.map((id) => choose(a, id).note ?? '')];
          for (const t of texts) {
            expect(t).not.toMatch(/[‘’]/);
            expect(t).not.toMatch(/\b\d+ (days?|weeks?|sessions?|sets?|reps?)\b/);
          }
        }
  });
  it('every note is kind and in UK English', () => {
    for (let days = 2; days <= 6; days++)
      for (const level of ['new', 'back', 'some', 'experienced'] as const)
        for (const id of SPLIT_IDS) {
          const n = choose(A({ days, level }), id).note ?? '';
          expect(n).not.toMatch(/\b(program|wrong|bad|fail|lazy|should have)\b/i);
          expect(n === '' || /^[A-Z]/.test(n)).toBe(true);
        }
  });
});

describe('answers are cleaned', () => {
  it('days 1 to 6, lengths 30/45/60, known levels, aims and places, a list of words to avoid', () => {
    expect(cleanAnswers({ days: 9, length: 50, level: 'pro', aim: 'x', place: 'park', avoid: 'squat' })).toEqual({
      days: 6,
      length: 45,
      level: 'some',
      aim: 'general',
      place: 'gym',
      avoid: [],
    });
    expect(cleanAnswers({ days: 1 }).days).toBe(1);
    expect(cleanAnswers({ days: 0 }).days).toBe(1);
    expect(cleanAnswers({ days: Number.NaN }).days).toBe(3);
    expect(cleanAnswers(null)).toEqual(base);
    expect(cleanAnswers({ avoid: [' Lunges ', '', 3, 'x'.repeat(100)] }).avoid).toEqual(['lunges']);
  });
});

describe('alternatives: the same movement pattern, and the home twin (fix 8, 18 Dec)', () => {
  it('the same pattern and the home version, both ways', () => {
    expect(alternatives('squat').map((x) => x.id)).toContain('gobletsquat');
    expect(alternatives('gobletsquat').map((x) => x.id)).toContain('squat');
    // A lat pulldown's home version is a row (no bar to hang from); the other vertical pulls are there too.
    expect(alternatives('latpull').map((x) => x.id)).toEqual(expect.arrayContaining(['csrow', 'pullup']));
    expect(alternatives('latpull').map((x) => x.id)).not.toContain('dbrow');
    // Every swap stays in its pattern apart from the home twin.
    for (const id of Object.keys(EXERCISES))
      for (const a of alternatives(id))
        expect(
          EXERCISES[a.id]?.pattern === EXERCISES[id]?.pattern ||
            EXERCISES[id]?.home === a.id ||
            EXERCISES[a.id]?.home === id,
          `${id} → ${a.id}`,
        ).toBe(true);
  });
  it('the machine lifts give every slot a machine version', () => {
    for (const [slot, id] of [
      ['bench', 'chestpress'],
      ['shoulderpress', 'machinepress'],
      ['hipthrust', 'hipthrustm'],
      ['splitsquat', 'smithsplit'],
      ['latraise', 'machinelat'],
      ['curl', 'preacher'],
    ] as const)
      expect(alternatives(slot).map((x) => x.id)).toContain(id);
  });
  it('at home, only exercises that need no gym', () => {
    expect(alternatives('gobletsquat', 'home').map((x) => x.id)).not.toContain('squat');
  });
  it('at home, home exercises that fill the same slot stand in for each other', () => {
    expect(alternatives('dbrow', 'home').map((x) => x.id)).toContain('csrow');
    expect(alternatives('csrow', 'home').map((x) => x.id)).toContain('dbrow');
    expect(alternatives('dbrdl', 'home').map((x) => x.id)).toContain('slrdl');
    expect(alternatives('slrdl', 'home').map((x) => x.id)).toContain('dbrdl');
    // Different main muscles in the same pattern are similar; a good morning never stands in for a single-leg hip thrust.
    expect(alternatives('rdl').find((x) => x.id === 'backext')?.similar).toBe(true);
    expect(alternatives('dbrow', 'home').find((x) => x.id === 'csrow')?.similar).toBeUndefined();
    expect(alternatives('squat').find((x) => x.id === 'gobletsquat')?.similar).toBeUndefined();
    expect(alternatives('slhipthrust', 'home').map((x) => x.id)).not.toContain('goodmorning');
    expect(alternatives('goodmorning', 'home').map((x) => x.id)).not.toContain('slhipthrust');
    // Gym exercises keep their own list first.
    expect(alternatives('squat')[0]?.id).toBe('gobletsquat');
  });
  it('an exercise not in the library gives none; every library one has at least one', () => {
    // The cable Pallof press (Team and Racket sport, 22 Dec) is trunk work too, after the bodyweight ones.
    expect(alternatives('deadbug').map((x) => x.id)).toEqual(['plank', 'sideplank', 'pallof']);
    expect(alternatives('nothing-like-this')).toEqual([]);
    for (const id of Object.keys(EXERCISES)) expect(alternatives(id).length, id).toBeGreaterThan(0);
  });
});

describe('swap order and labels (review, 18 Dec)', () => {
  it('at the gym the same pattern comes first; at home the home version leads', () => {
    const gym = alternatives('pullup').map((x) => x.id);
    expect(gym.indexOf('latpull')).toBeLessThan(gym.indexOf('dbrow'));
    expect(alternatives('pullup', 'home')[0]?.id).toBe('dbrow');
  });
});
