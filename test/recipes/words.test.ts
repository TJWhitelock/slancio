// The recipe screens' words (src/shared/recipes/words.ts): each reason line word for word, and a scan that keeps the
// switches, filters and lines plain and honest. They say what the app did, never that food is "healthy" or "safe",
// never name a condition, never tell anyone to see someone, and never scold ("missed") or push ("nudge").
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type MealAim, pickSize, type SizeReason } from '../../src/shared/recipes/rules.ts';
import type { Meal, Size, Sizes } from '../../src/shared/recipes/types.ts';
import * as words from '../../src/shared/recipes/words.ts';
import { reasonLine, rowFigures } from '../../src/shared/recipes/words.ts';

const FIX = join(import.meta.dirname, 'fixtures', 'expected');
const sizesOf = (name: string): Sizes => JSON.parse(readFileSync(join(FIX, `test-bowl-${name}.json`), 'utf8')).sizes;

/** The line for a fixture recipe at an aim, within caps. */
function line(name: string, meal: Meal, aim: MealAim, saltCg: number | null = null, satFatDg: number | null = null) {
  const sz = sizesOf(name);
  const p = pickSize(sz, aim, { saltCg, satFatDg });
  if (!p) throw new Error(`${name}: nothing fits`);
  return { reason: p.reason, line: reasonLine(p.reason, meal, aim, p.size, sz.floor_g) };
}

describe('reason lines, word for word', () => {
  it.each([
    ['basic', 'dinner', { by: 'kcal', value: 700 }, 'sized', 'Sized for your dinner'],
    [
      'salty',
      'dinner',
      { by: 'kcal', value: 500 },
      'up:salt',
      'Closest to your dinner (500 kcal): 409 kcal. A bigger portion would take salt over 2 g.',
    ],
    ['count', 'lunch', { by: 'kcal', value: 600 }, 'up:max', 'Largest size: 300 kcal.'],
    ['pouch', 'dinner', { by: 'kcal', value: 1000 }, 'up:range', 'Largest size: 716 kcal.'],
    ['narrow', 'dinner', { by: 'kcal', value: 100 }, 'down:protein', 'Kept at 30 g protein.'],
    ['basic', 'dinner', { by: 'kcal', value: 400 }, 'down:min', 'Smallest size: 659 kcal.'],
    ['count', 'lunch', { by: 'kcal', value: 250 }, 'closest', 'Closest to your lunch (250 kcal): 204 kcal.'],
    [
      'count',
      'lunch',
      { by: 'protein', value: 40 },
      'closest',
      'Closest to your lunch (40 g protein): 33.8 g protein.',
    ],
    ['count', 'lunch', { by: 'protein', value: 60 }, 'up:max', 'Largest size: 50.5 g protein.'],
    ['fixed', 'breakfast', { by: 'kcal', value: 600 }, 'fixed', 'Made as written: baked in a fixed dish.'],
    ['fixed', 'breakfast', { by: 'none' }, 'fixed', 'Made as written: baked in a fixed dish.'],
    ['basic', 'snack', { by: 'none' }, 'sized', 'As written for one.'],
  ] as [string, Meal, MealAim, SizeReason, string][])('%s, %s, %j: %s', (name, meal, aim, reason, text) => {
    expect(line(name, meal, aim)).toEqual({ reason, line: text });
  });

  it("says when the meal's salt or saturated-fat share stops a bigger portion", () => {
    expect(line('salty', 'lunch', { by: 'kcal', value: 450 }, 180)).toEqual({
      reason: 'up:salt-share',
      line: 'Closest to your lunch (450 kcal): 343 kcal. A bigger portion would take salt over your share for this meal.',
    });
    expect(line('count', 'dinner', { by: 'kcal', value: 400 }, null, 30)).toEqual({
      reason: 'up:satfat-share',
      line: 'Closest to your dinner (400 kcal): 204 kcal. A bigger portion would take saturated fat over your share for this meal.',
    });
  });

  it('has the fixed lines', () => {
    expect(words.LINE_MODERATE).toBe('More protein than your moderate share; this is the smallest size.');
    expect(words.LINE_AS_WRITTEN).toBe('As written for one.');
    expect(words.LINE_PORTIONS).toBe('Times and pan sizes are for one portion.');
    expect(words.SWITCH_WORDS.lowerSatFat.label).toBe('Lower saturated fat');
    expect(words.SWITCH_WORDS.lessSalt.label).toBe('Less salt');
    expect(words.SWITCH_WORDS.moderateProtein.label).toBe('Moderate protein');
    // One short clause each (the owner's mockup: no helper text beyond what a rule needs).
    expect(words.SWITCH_WORDS.lowerSatFat.detail).toBe('Saturated fat: up to 7% of your calories, not 10%.');
    expect(words.SWITCH_WORDS.lessSalt.detail).toBe('Salt: up to 5 g a day across your meals.');
    expect(words.SWITCH_WORDS.moderateProtein.detail).toBe('Protein: 0.8 g per kg of body weight a day.');
    expect(words.LIST_WORDS.timesNote).toBe('4 times adds a snack.');
    expect(words.FILTER_WORDS.kettleNote).toBe('Both allow a kettle; No-cook a blender too.');
    expect(words.overShareLine('salt')).toBe('Takes salt over your share for this meal.');
    expect(words.overShareLine('satfat')).toBe('Takes saturated fat over your share for this meal.');
    expect([words.FILTER_WORDS.microwaveOnly, words.FILTER_WORDS.noCook]).toEqual(['Microwave only', 'No-cook']);
    expect([words.FILTER_WORDS.freezes, words.FILTER_WORDS.packedLunch]).toEqual(['Freezes', 'Packed lunch']);
  });

  it("shows a row's figures for your portion", () => {
    const s = sizesOf('pouch').stepper[2] as Size;
    expect(rowFigures(s, 25, true)).toBe('610 kcal · 41.8 g protein · 25 min');
    expect(rowFigures(s, 25, false)).toBe('41.8 g protein · 25 min');
    expect(rowFigures(s, 5, true, true)).toBe('610 kcal · 41.8 g protein · 5 min plus overnight in the fridge');
  });
});

// --- banned wording ------------------------------------------------------------------------------------------------

const BANNED: [string, RegExp][] = [
  ['health claims', /\b(?:heart-)?healthy\b|\bhealthier\b|\bunhealthy\b/i],
  ['"safe"', /\bsafe(?:r|ly|st)?\b/i],
  ['scolding or pushing', /\bmissed\b|\bnudge/i],
  [
    'condition names',
    /\bheart\b|\bdiabet|\bhypertens|\bblood pressure\b|\bcholesterol|\bkidney|\bstroke\b|\bcardi|\bcoeliac|\bceliac|\bgout\b|\bliver disease|\bcondition/i,
  ],
  [
    'referral phrases',
    /\bGP\b|\bdoctor|\bdietitian|\bpharmacist|\bnurse\b|\bclinician|\bspeak (?:to|with)\b|\btalk (?:to|with)\b|\bask your\b|\bseek\b|\bconsult|\bmedical advice|\bget (?:it )?checked/i,
  ],
];

/** Every string the words module can show: its constants, and its lines for every reason, meal and kind of aim. */
function everyString(): string[] {
  const out: string[] = [];
  const walk = (v: unknown): void => {
    if (typeof v === 'string') out.push(v);
    else if (typeof v === 'function') out.push(String((v as (n: number) => string)(15)));
    else if (v && typeof v === 'object') for (const x of Object.values(v)) walk(x);
  };
  walk(
    Object.fromEntries(
      Object.entries(words).filter(([k]) => k !== 'reasonLine' && k !== 'rowFigures' && k !== 'sizeFigure'),
    ),
  );
  const size = sizesOf('basic').stepper[0] as Size;
  const reasons: SizeReason[] = [
    'fixed',
    'sized',
    'closest',
    'up:salt',
    'up:rule2',
    'up:range',
    'up:max',
    'up:salt-share',
    'up:satfat-share',
    'down:protein',
    'down:min',
    'down:salt',
    'down:rule2',
    'down:range',
  ];
  const aims: MealAim[] = [{ by: 'kcal', value: 700 }, { by: 'protein', value: 30 }, { by: 'none' }];
  for (const r of reasons)
    for (const m of ['breakfast', 'lunch', 'dinner', 'snack'] as Meal[])
      for (const a of aims) out.push(reasonLine(r, m, a, size, 30));
  out.push(rowFigures(size, 20, true, true));
  return out;
}

describe('banned wording', () => {
  it('catches what it is meant to catch', () => {
    const samples = [
      'A healthy choice',
      'heart-healthy',
      'Safer for you',
      'eat safely',
      'You missed a meal',
      'a gentle nudge',
      'for heart disease',
      'if you have diabetes',
      'high blood pressure',
      'See your GP',
      'Talk to your doctor',
      'Ask your pharmacist',
      'Speak to a dietitian',
    ];
    for (const s of samples)
      expect(
        BANNED.some(([, re]) => re.test(s)),
        s,
      ).toBe(true);
    for (const s of ['Less salt', 'Lower saturated fat', 'Moderate protein', 'Sized for your dinner'])
      expect(
        BANNED.some(([, re]) => re.test(s)),
        s,
      ).toBe(false);
  });

  it('is in none of the lines, switches or filters', () => {
    const all = everyString();
    expect(all.length).toBeGreaterThan(150);
    const found = all.flatMap((s) => BANNED.filter(([, re]) => re.test(s)).map(([what]) => `${what}: ${s}`));
    expect(found).toEqual([]);
  });

  it('is in neither the words nor the rules source', () => {
    for (const f of ['words.ts', 'rules.ts']) {
      const t = readFileSync(join(import.meta.dirname, '..', '..', 'src', 'shared', 'recipes', f), 'utf8');
      const found = BANNED.filter(([, re]) => re.test(t)).map(([what]) => what);
      expect(found, f).toEqual([]);
    }
  });
});
