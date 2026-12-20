// The "Your health" words (backlog C1–C4, owner, 20 Dec): one file, checked here. No referral lines of any kind; the
// app never names a condition back (only the questions name one); never "missed"; no exclamation marks.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as W from '../../src/app/lib/healthwords.ts';

const SRC = readFileSync(new URL('../../src/app/lib/healthwords.ts', import.meta.url), 'utf8');
/** Every string the file says, the functions' included (with sample values). */
const all = (): string[] => {
  const out: string[] = [];
  for (const [k, v] of Object.entries(W)) {
    if (typeof v === 'string') out.push(`${k}: ${v}`);
    else if (typeof v === 'function') {
      const f = v as (...a: unknown[]) => string;
      out.push(`${k}: ${k === 'addFrom' ? f(200, '2027-03') : k === 'noLoss' ? f(1400) : f('2027-02-14')}`);
    } else if (v && typeof v === 'object') for (const [j, s] of Object.entries(v)) out.push(`${k}.${j}: ${s}`);
  }
  return out;
};
const QUESTIONS = /^(Q_|TICK_|BABY|AGO|EAT|DUE|GROUP_|TITLE|INTRO|YES|NO:|NEXT|SKIP|SAVE|CLEAR)/;

describe('the health words', () => {
  it('never refer anyone anywhere', () => {
    const banned =
      /\b(GPs?|doctors?|nurses?|midwi(fe|ves)|specialists?|care team|helplines?|999|111|Beat|clinicians?|physio|dietitians?|pharmacists?|A&E|NHS)\b/i;
    const hits = all().filter((s) => banned.test(s));
    expect(hits).toEqual([]);
    // Nor anywhere in the file's code.
    expect(SRC.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l) && banned.test(l))).toEqual([]);
  });
  it('ask "Have you been told…" where a professional would have said so', () => {
    expect(W.Q_TOLD.startsWith('Have you been told')).toBe(true);
    expect(W.Q_COND.startsWith('Have you been told')).toBe(true);
    expect(W.Q_LIMIT.startsWith('Have you been told')).toBe(true);
  });
  it('name no condition outside the questions: they say what changed', () => {
    const named =
      /pregnan|baby|birth\b|breastfe|eating disorder|anorex|bulim|heart|blood|diabet|kidney|hypermob|ME\/CFS|COVID|chest|faint|dizz|medic|condition|recover/i;
    const said = all().filter((s) => !QUESTIONS.test(s));
    expect(said.filter((s) => named.test(s.slice(s.indexOf(':') + 1)))).toEqual([]);
  });
  it('never say "missed", never shout, and nudge no one', () => {
    for (const s of all()) {
      expect(s, s).not.toMatch(/missed|!|don’t forget|try to|keep going|great|well done/i);
    }
  });
  it('every added screen: no promises of safety, no nudges, and "should" only in its one approved question', () => {
    const files = [
      'src/app/lib/healthwords.ts',
      'src/app/lib/health.ts',
      'src/app/views/setup/Health.tsx',
      'src/app/views/settings/health.tsx',
    ];
    const banned = /\b(safe|safely|safety|injur(y|ies)|prevents?|protects?|nudges?|missed)\b/i;
    for (const f of files) {
      const said = readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8')
        .split('\n')
        .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
        .map((l) => l.replace(/\/\/.*$/, ''))
        .join('\n')
        .split(W.Q_ELSE)
        .join('');
      expect(said.match(banned)?.[0] ?? null, f).toBeNull();
      expect(said.match(/\bshould\b/i)?.[0] ?? null, f).toBeNull();
    }
    expect(W.Q_ELSE).toBe('Anything else your training should allow for?');
  });
  it('say what changes in plain lines', () => {
    expect(W.STOP).toBe(
      'Slancio isn’t suggesting workouts or cardio. A training plan can’t judge this. Sessions you add yourself, and logging, still work.',
    );
    expect(W.noLoss(1400)).toBe('Lose fat isn’t offered, and calorie targets stay at 1,400 kcal or more.');
    expect(W.noLoss(null)).toBe('Lose fat isn’t offered.');
    expect(W.addFrom(200, '2027-03')).toBe('From March: 200 kcal more a day.');
    expect(W.addFrom(330, null)).toBe('330 kcal more a day.');
    expect(W.monthText('2027-06')).toBe('June 2027');
  });
});
