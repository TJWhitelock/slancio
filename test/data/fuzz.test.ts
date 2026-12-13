// Property-based ("fuzz") tests: fast-check throws thousands of random, half-valid and hostile inputs
// at the code that cleans loaded data and merges changes from two devices, and checks rules that must
// hold for every input, not just the examples written by hand in validate.test.ts and merge.test.ts.
// If a rule breaks, fast-check shrinks the input to the smallest one that still fails and prints it.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { WHOLE, mergeDoc } from '../../src/shared/model/merge.ts';
import { cleanBody, cleanCfg, cleanDay, cleanDocs, cleanText } from '../../src/shared/model/validate.ts';

const BAD_KEYS = ['__proto__', 'constructor', 'prototype'];

// Field names the cleaner reads, so random objects often look like real data and reach the deeper rules.
const FIELDS = (
  'accent body cards cfg checks className cue done exam extra feel flags food from goal gym habits hi id items look matchPhone ' +
  'kcal kind label list lo meals meas mins n name off order period pick picks schedule sets settings show ' +
  'skip start step t text title to txt w weighDays workouts data'
).split(' ');

const DAYS = ['2026-01-05', '2026-01-31', '2026-02-29', '2026-12-25', '2025-13-01'];
const DOC_NAMES = ['cfg', 'body', 'm-2026-01', 'm-2026-12', 'm-2025-13', 'm-2026-1', ...BAD_KEYS];

const key = fc.oneof(
  { weight: 5, arbitrary: fc.constantFrom(...FIELDS) },
  { weight: 2, arbitrary: fc.constantFrom(...BAD_KEYS, ...DAYS, 'routine', 'mon', 'a1') },
  { weight: 1, arbitrary: fc.string({ maxLength: 12 }) },
);

const leaf = fc.oneof(
  fc.string({ maxLength: 40 }),
  fc.string({ unit: 'binary', maxLength: 20 }), // control characters, lone surrogates and other awkward text
  fc.constantFrom(
    '07:30',
    '24:00',
    '2026-01-05',
    '<img src=x onerror=alert(1)>',
    '1e400',
    ' ',
    '',
    'easy',
    'right',
    'hard',
  ),
  fc.double(), // includes NaN, Infinity and -0
  fc.integer(),
  fc.boolean(),
  fc.constant(null),
);

// Objects are built from [key, value] pairs so "__proto__" becomes a real key, as JSON.parse would make it.
const { value } = fc.letrec<{ value: unknown }>((tie) => ({
  value: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    leaf,
    fc.array(tie('value'), { maxLength: 6 }),
    fc.array(fc.tuple(key, tie('value')), { maxLength: 8 }).map((pairs) => Object.fromEntries(pairs)),
  ),
}));

// A set of saved documents, in the shape the server, this phone or a backup file would give.
const docs = fc
  .array(fc.tuple(fc.constantFrom(...DOC_NAMES), fc.record({ t: leaf, data: value }, { requiredKeys: [] })), {
    maxLength: 6,
  })
  .map((pairs) => Object.fromEntries(pairs));

const anything = fc.oneof(value, docs, fc.anything());

/** Every object inside v, including v itself. */
function* objectsIn(v: unknown): Generator<object> {
  if (!v || typeof v !== 'object') return;
  yield v;
  for (const child of Object.values(v)) yield* objectsIn(child);
}

const prototypeKeysBefore = Object.getOwnPropertyNames(Object.prototype).sort();

// A fully filled-in day, so the attack test below starts from valid data that reaches every rule.
const SAMPLE_DAY = {
  t: { a1: { m: 30, k: 'routine', l: 'Stretch' } },
  meals: { breakfast: { id: 'oats', n: 'Oats', kcal: 350, p: 20, done: true, c: 50, f: 8, fi: 6 } },
  pick: { lunch: 'wrap' },
  extra: [{ id: 'x1', label: 'Walk', kind: 'routine', mins: 20, s: '07:30', e: '07:50', done: true }],
  skip: { a1: { to: '2026-01-06' } },
  off: 'Holiday',
  period: true,
  w: 62.5,
  brisk: 25,
  hab: { water: true },
  gym: { choice: 'upper', done: true, feel: 'hard', sets: { bench: [{ w: 40, r: 8, pr: null }] } },
  food: [{ n: 'Apple', kcal: 80, p: 0 }],
  mfp: { kcal: 1800, p: 120, c: 180, f: 60, fi: 25 },
};

/** Valid data with one hostile key or value planted in one of its objects, picked at random. */
const attacked = (sample: () => object) =>
  fc
    .record({
      at: fc.nat(),
      k: fc.oneof(fc.constantFrom(...BAD_KEYS), key),
      v: fc.oneof(value, fc.constant({ '<polluted>': true })),
    })
    .map(({ at, k, v }) => {
      const data = sample();
      // Plain objects only: JSON (the only way data reaches the app) cannot put named keys on a list.
      const objects = [...objectsIn(data)].filter((o) => !Array.isArray(o));
      const target = objects[at % objects.length] as object;
      // defineProperty makes a real own key even for "__proto__", as JSON.parse does.
      Object.defineProperty(target, k, { value: v, enumerable: true, writable: true, configurable: true });
      return data;
    });

describe('cleaning loaded data, for any input', () => {
  it('never throws, and returns only plain JSON data', () => {
    fc.assert(
      fc.property(anything, (input) => {
        const out = cleanDocs(input);
        expect(JSON.parse(JSON.stringify(out))).toEqual(out);
      }),
      { numRuns: 500 },
    );
  });

  it('never keeps a prototype-pollution key and never changes Object.prototype', () => {
    fc.assert(
      fc.property(docs, (input) => {
        for (const o of objectsIn(cleanDocs(input))) {
          for (const k of BAD_KEYS) expect(Object.hasOwn(o, k)).toBe(false);
          expect([Object.prototype, Array.prototype, null]).toContain(Object.getPrototypeOf(o));
        }
        expect(Object.getOwnPropertyNames(Object.prototype).sort()).toEqual(prototypeKeysBefore);
      }),
      { numRuns: 500 },
    );
  });

  it('drops a hostile key planted anywhere in real settings or a real day', () => {
    const cases = fc.oneof(
      attacked(() => ({ cfg: { t: 1, data: defaultCfg() } })),
      attacked(() => ({ 'm-2026-01': { t: 1, data: { '2026-01-05': structuredClone(SAMPLE_DAY) } } })),
    );
    fc.assert(
      fc.property(cases, (input) => {
        const out = cleanDocs(input);
        expect(JSON.stringify(out)).not.toContain('<polluted>');
        for (const o of objectsIn(out)) {
          for (const k of BAD_KEYS) expect(Object.hasOwn(o, k)).toBe(false);
          expect([Object.prototype, Array.prototype, null]).toContain(Object.getPrototypeOf(o));
        }
        expect(Object.getOwnPropertyNames(Object.prototype).sort()).toEqual(prototypeKeysBefore);
      }),
      { numRuns: 1000 },
    );
    // About 2 seconds on a laptop: an explicit limit, so a slow CI machine can't push it past the 5-second default.
  }, 60_000);

  it('gives the same result when cleaned data is cleaned again', () => {
    fc.assert(
      fc.property(docs, (input) => {
        const once = cleanDocs(input);
        expect(cleanDocs(once)).toEqual(once);
      }),
      { numRuns: 300 },
    );
  });

  it('cleans each kind of document without throwing or changing what it was given', () => {
    fc.assert(
      fc.property(value, (input) => {
        const before = structuredClone(input);
        for (const clean of [cleanCfg, cleanBody, cleanDay]) {
          const out: unknown = clean(input);
          expect(JSON.parse(JSON.stringify(out))).toEqual(out);
        }
        expect(input).toEqual(before);
      }),
      { numRuns: 300 },
    );
  });

  it('keeps text within its length limit and free of control characters', () => {
    fc.assert(
      fc.property(fc.anything(), fc.integer({ min: 0, max: 600 }), (input, n) => {
        const out = cleanText(input, n);
        expect(typeof out).toBe('string');
        expect(out.length).toBeLessThanOrEqual(n);
        // biome-ignore lint/suspicious/noControlCharactersInRegex: checking that control characters are gone
        expect(out).not.toMatch(/[\u0000-\u001f\u007f]/);
      }),
    );
  });
});

describe('merging a month changed on two devices, for any input', () => {
  const day = fc.constantFrom(...DAYS, '2026-01-06', ...BAD_KEYS);
  const month = fc.array(fc.tuple(day, value), { maxLength: 6 }).map((pairs) => Object.fromEntries(pairs));

  it('keeps this phone’s version of changed days and the other device’s version of the rest', () => {
    fc.assert(
      fc.property(month, month, fc.array(day, { minLength: 1, maxLength: 4 }), (mine, theirs, dirty) => {
        const { data, how } = mergeDoc('m-2026-01', mine, theirs, dirty);
        const out = data as Record<string, unknown>;
        expect(how).toBe('days');
        for (const d of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
          if (dirty.includes(d)) {
            expect(Object.hasOwn(out, d)).toBe(Object.hasOwn(mine, d));
            if (Object.hasOwn(mine, d)) expect(out[d]).toBe(mine[d]);
          } else {
            expect(Object.hasOwn(out, d)).toBe(Object.hasOwn(theirs, d));
            if (Object.hasOwn(theirs, d)) expect(out[d]).toBe(theirs[d]);
          }
        }
        expect(Object.getOwnPropertyNames(Object.prototype).sort()).toEqual(prototypeKeysBefore);
      }),
      { numRuns: 500 },
    );
  });

  it('keeps this phone’s copy whole for settings, the body log, or a whole-document change', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('cfg', 'body', 'm-2026-01'),
        value,
        value,
        fc.option(fc.array(fc.oneof(day, fc.constant(WHOLE)), { maxLength: 4 }), { nil: undefined }),
        (name, mine, theirs, dirty) => {
          const merged = mergeDoc(name, mine, theirs, dirty);
          if (merged.how === 'mine') expect(merged.data).toBe(mine);
          else expect(name.startsWith('m-') && dirty && !dirty.includes(WHOLE)).toBe(true);
        },
      ),
      { numRuns: 500 },
    );
  });
});
