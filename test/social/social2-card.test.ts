// Social, stage 2: the rules for the weekly card and the share switches, shared by the app and the server. The card is
// an allow-list: each area has its own fields, numbers in range, short cleaned names, the week it is for, and nothing
// else. Made-up names only.
import { describe, expect, it } from 'vitest';
import {
  CARD_MAX,
  type Card,
  cardAreas,
  cardText,
  filterCard,
  fitCard,
  parseCard,
  parseShare,
  SHARE_DEFAULTS,
  SHARE_KEYS,
  SHARE_OFF,
  type Share,
  socialName,
} from '../../src/shared/social.ts';
/** Finished workouts and the week's study target on (the defaults before 17 Dec, now off until chosen). */
const WT = { ...SHARE_OFF, workouts: true, target: true };

const WEEK = '2026-12-07'; // a Monday
const FULL: Card = {
  week: WEEK,
  workouts: { n: 3, last: { name: 'Lower A', d: '2026-12-09', mins: 52 } },
  tops: [
    { name: 'Squat', w: 80, r: 5 },
    { name: 'Bench press', w: 52.5, r: 8 },
  ],
  target: true,
  names: { hit: ['Practice Exam'], done: [{ plan: 'Practice Exam', exam: 'Part A', d: '2026-12-08' }] },
  protein: { days: 4 },
};
const ALL: Share = { workouts: true, tops: true, target: true, names: true, protein: true };
const copy = (): Record<string, unknown> => structuredClone(FULL) as unknown as Record<string, unknown>;

describe('the share switches', () => {
  it('are five, all off until saved, and the page starts with every one off (ranked list 12)', () => {
    expect([...SHARE_KEYS]).toEqual(['workouts', 'tops', 'target', 'names', 'protein']);
    expect(SHARE_OFF).toEqual({ workouts: false, tops: false, target: false, names: false, protein: false });
    // Ranked list 12 (17 Dec): nothing is pre-ticked; every switch starts off.
    expect(SHARE_DEFAULTS).toEqual(SHARE_OFF);
  });
  it('are read only as exactly those five booleans', () => {
    expect(parseShare(ALL)).toEqual(ALL);
    expect(parseShare({ ...ALL, weight: true })).toBeNull();
    expect(parseShare({ ...ALL, protein: 'yes' })).toBeNull();
    const { tops: _, ...four } = ALL;
    expect(parseShare(four)).toBeNull();
    for (const bad of [null, [], 'x', 1, [true, true, true, true, true]]) expect(parseShare(bad)).toBeNull();
    // A prototype key is just another unknown key.
    expect(
      parseShare(
        JSON.parse('{"__proto__":{"x":1},"workouts":true,"tops":true,"target":true,"names":true,"protein":true}'),
      ),
    ).toBeNull();
  });
});

describe('a name on the card', () => {
  it('is cleaned like a display name: one line, 40 characters at most, never an @, never blank', () => {
    expect(cardText('Lower A')).toBe('Lower A');
    expect(cardText('x'.repeat(40))).toBe('x'.repeat(40));
    for (const bad of [
      'x'.repeat(41),
      '',
      '   ',
      ' Lower A',
      'Lower\nA',
      'alexorg@example.com',
      'a＠b',
      '​​',
      'A‮B',
      7,
      null,
    ])
      expect(cardText(bad), JSON.stringify(bad)).toBeNull();
  });
});

describe('a card', () => {
  it('takes every area with its allowed fields', () => {
    expect(parseCard(FULL, WEEK)).toEqual(FULL);
    expect(parseCard({ week: WEEK }, WEEK)).toEqual({ week: WEEK });
    const noMins = copy();
    delete (noMins.workouts as { last: Record<string, unknown> }).last.mins;
    expect(parseCard(noMins, WEEK)?.workouts?.last).toEqual({ name: 'Lower A', d: '2026-12-09' });
  });
  it('refuses anything not on the list: an extra key anywhere, or another person named', () => {
    const extras: ((c: Record<string, unknown>) => void)[] = [
      (c) => {
        c.weight = 70;
      },
      (c) => {
        c.meals = [];
      },
      (c) => {
        c.handle = 'sam_p';
      },
      (c) => {
        c.user = 'sam';
      },
      (c) => {
        (c.workouts as Record<string, unknown>).kg = 4000;
      },
      (c) => {
        (c.workouts as { last: Record<string, unknown> }).last.sets = [];
      },
      (c) => {
        (c.tops as Record<string, unknown>[])[0] = { name: 'Squat', w: 80, r: 5, e1rm: 90 };
      },
      (c) => {
        (c.names as Record<string, unknown>).missed = ['Spanish'];
      },
      (c) => {
        (c.names as { done: Record<string, unknown>[] }).done[0] = { plan: 'P', d: '2026-12-08', score: 70 };
      },
      (c) => {
        (c.protein as Record<string, unknown>).grams = 120;
      },
      (c) => {
        c.target = { hit: true, hours: 4 };
      },
    ];
    for (const f of extras) {
      const c = copy();
      f(c);
      expect(parseCard(c, WEEK), JSON.stringify(c)).toBeNull();
    }
  });
  it('refuses numbers out of range or of the wrong kind', () => {
    const bad: [string, (c: Record<string, unknown>) => void][] = [
      ['no workouts', (c) => ((c.workouts as Record<string, unknown>).n = 0)],
      ['too many workouts', (c) => ((c.workouts as Record<string, unknown>).n = 15)],
      ['a part workout', (c) => ((c.workouts as Record<string, unknown>).n = 2.5)],
      ['a string count', (c) => ((c.workouts as Record<string, unknown>).n = '3')],
      ['minutes 0', (c) => ((c.workouts as { last: Record<string, unknown> }).last.mins = 0)],
      ['minutes too long', (c) => ((c.workouts as { last: Record<string, unknown> }).last.mins = 601)],
      ['weight 0', (c) => ((c.tops as Record<string, unknown>[])[0] = { name: 'Squat', w: 0, r: 5 })],
      ['weight too big', (c) => ((c.tops as Record<string, unknown>[])[0] = { name: 'Squat', w: 1000.5, r: 5 })],
      ['weight too fine', (c) => ((c.tops as Record<string, unknown>[])[0] = { name: 'Squat', w: 80.123, r: 5 })],
      [
        'weight infinite',
        (c) => ((c.tops as Record<string, unknown>[])[0] = { name: 'Squat', w: Number.POSITIVE_INFINITY, r: 5 }),
      ],
      ['reps 0', (c) => ((c.tops as Record<string, unknown>[])[0] = { name: 'Squat', w: 80, r: 0 })],
      ['reps too many', (c) => ((c.tops as Record<string, unknown>[])[0] = { name: 'Squat', w: 80, r: 101 })],
      ['too many lifts', (c) => (c.tops = Array.from({ length: 11 }, (_, i) => ({ name: `Lift ${i}`, w: 10, r: 5 })))],
      ['no lifts', (c) => (c.tops = [])],
      ['protein 0 days', (c) => (c.protein = { days: 0 })],
      // The days so far would show the days missed, and when the app was last opened: never on a card.
      ['protein with the days so far', (c) => (c.protein = { days: 2, of: 4 } as unknown as { days: number })],
      ['protein 8 days', (c) => (c.protein = { days: 8 })],
      ['target not true', (c) => (c.target = false)],
      ['names empty', (c) => (c.names = {})],
      ['names hit empty', (c) => (c.names = { hit: [] })],
      ['too many plans', (c) => (c.names = { hit: Array.from({ length: 7 }, (_, i) => `Plan ${i}`) })],
    ];
    for (const [what, f] of bad) {
      const c = copy();
      f(c);
      expect(parseCard(c, WEEK), what).toBeNull();
    }
  });
  it('refuses names that are not clean, long or blank', () => {
    for (const name of ['x'.repeat(41), 'alexorg@example.com', '', ' Squat', 'Sq\nuat']) {
      const c = copy();
      (c.tops as Record<string, unknown>[])[0] = { name, w: 80, r: 5 };
      expect(parseCard(c, WEEK), name).toBeNull();
      const d = copy();
      (d.workouts as { last: Record<string, unknown> }).last.name = name;
      expect(parseCard(d, WEEK), name).toBeNull();
      const e = copy();
      e.names = { hit: [name] };
      expect(parseCard(e, WEEK), name).toBeNull();
    }
  });
  it('is for the week given, with each day in that week', () => {
    expect(parseCard({ ...FULL, week: '2026-11-30' }, WEEK)).toBeNull();
    expect(parseCard({ ...FULL, week: '2026-12-14' }, WEEK)).toBeNull();
    expect(parseCard({ workouts: FULL.workouts }, WEEK)).toBeNull();
    expect(parseCard({ ...FULL, week: 20261207 }, WEEK)).toBeNull();
    const c = copy();
    (c.workouts as { last: Record<string, unknown> }).last.d = '2026-12-14';
    expect(parseCard(c, WEEK)).toBeNull();
    const e = copy();
    (e.names as { done: Record<string, unknown>[] }).done[0] = { plan: 'P', d: '2026-12-06' };
    expect(parseCard(e, WEEK)).toBeNull();
  });
  it('is not a list, a string or nothing, and is never larger than the cap', () => {
    for (const bad of [null, undefined, [], 'card', 3, [FULL]]) expect(parseCard(bad, WEEK)).toBeNull();
    // Ten lifts and six plans with 40-character names still fit under the cap.
    const big: Card = {
      ...FULL,
      tops: Array.from({ length: 10 }, (_, i) => ({ name: `${'L'.repeat(38)}${i}${i}`, w: 999.75, r: 100 })),
      names: {
        hit: Array.from({ length: 6 }, (_, i) => `${'P'.repeat(39)}${i}`),
        done: Array.from({ length: 6 }, (_, i) => ({
          plan: `${'P'.repeat(39)}${i}`,
          exam: `${'E'.repeat(39)}${i}`,
          end: true as const,
          d: '2026-12-08',
        })),
      },
    };
    expect(parseCard(big, WEEK)).toEqual(big);
    expect(JSON.stringify(big).length).toBeLessThanOrEqual(CARD_MAX);
    // Wider characters push it over: refused.
    const wide = structuredClone(big);
    wide.tops = (wide.tops ?? []).map((t, i) => ({ ...t, name: `${'💪'.repeat(19)}${i}` }));
    wide.names = {
      hit: (big.names?.hit ?? []).map((_, i) => `${'📚'.repeat(19)}${i}`),
      done: (big.names?.done ?? []).map((x, i) => ({
        ...x,
        plan: `${'📚'.repeat(19)}${i}`,
        exam: `${'📝'.repeat(19)}${i}`,
      })),
    };
    expect(new TextEncoder().encode(JSON.stringify(wide)).length).toBeGreaterThan(CARD_MAX);
    expect(parseCard(wide, WEEK)).toBeNull();
  });
});

describe('filtering a card by the switches', () => {
  it('keeps only the areas switched on, and the plans that hit only with the target on too', () => {
    expect(filterCard(FULL, ALL)).toEqual(FULL);
    expect(filterCard(FULL, SHARE_OFF)).toEqual({ week: WEEK });
    expect(cardAreas(filterCard(FULL, WT))).toEqual(['workouts', 'target']);
    // Names on, target off: finished plans and exams, but not which plans hit a target nobody sees.
    expect(filterCard(FULL, { ...SHARE_OFF, names: true }).names).toEqual({ done: FULL.names?.done });
    const onlyHit: Card = { week: WEEK, names: { hit: ['Practice Exam'] } };
    expect(filterCard(onlyHit, { ...SHARE_OFF, names: true })).toEqual({ week: WEEK });
    for (const k of SHARE_KEYS) {
      const one = filterCard(FULL, { ...SHARE_OFF, [k]: true, ...(k === 'names' ? { target: true } : {}) });
      expect(cardAreas(one)).toContain(k);
    }
  });
});

describe('review r1 nits', () => {
  it('names lose hidden characters too: tag characters, the soft hyphen, the grapheme joiner, annotation marks', () => {
    // Written as code points, so the test file itself holds no invisible characters.
    const hidden = [0xe0041, 0xad, 0x34f, 0x180e, 0xfff9, 0xfffb, 0x2062, 0x206b, 0xe0105].map((c) =>
      String.fromCodePoint(c),
    );
    for (const h of hidden) expect(cardText(`Lower${h} A`)).toBeNull();
    expect(socialName(`Sam${hidden[0]}${hidden[1]}`)).toBe('Sam');
    // Emoji keep their variation selector.
    const heart = String.fromCodePoint(0x2764, 0xfe0f);
    expect(cardText(`Leg day ${heart}`)).toBe(`Leg day ${heart}`);
  });
  it('a card heavy with long names in a script of several bytes a letter is trimmed to fit, lifts first', () => {
    const long = (i: number): string => `${'試験'.repeat(19)}${i}`;
    const c: Card = {
      week: WEEK,
      workouts: { n: 2, last: { name: 'Lower A', d: WEEK } },
      tops: Array.from({ length: 10 }, (_, i) => ({ name: long(i), w: 80, r: 5 })),
      target: true,
      names: {
        hit: Array.from({ length: 6 }, (_, i) => long(i)),
        done: Array.from({ length: 6 }, (_, i) => ({ plan: long(i), exam: long(i + 10), d: WEEK })),
      },
    };
    const f = fitCard(c);
    expect(new TextEncoder().encode(JSON.stringify(f)).length).toBeLessThanOrEqual(CARD_MAX);
    expect(parseCard(JSON.parse(JSON.stringify(f)), WEEK)).toEqual(f);
    expect(f.tops).toBeUndefined();
    expect(f.workouts).toEqual(c.workouts);
    expect(f.target).toBe(true);
    // A card that fits is left as it is.
    expect(fitCard(FULL)).toEqual(FULL);
  });
});
