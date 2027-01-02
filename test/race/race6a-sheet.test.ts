// Race plans 6a on the goal sheet (mockups 1 and 4, Recommended): "Gym days during this plan" with four rows and
// nothing picked, the runs line and the line about full body; the plan preview asks to line up the gym's easier weeks,
// Yes · No, nothing picked. Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD, today, wkStart } from '../../src/shared/model/dates.ts';
import { chooseSplit, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import type { Goal } from '../../src/shared/model/goalplan.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { useDocs as setDocs } from '../fixtures.ts';

const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};
function withGoal(split: boolean): void {
  const t = today(),
    // Get quicker (1 Jan): only it has the hard session these tests read.
    g: Goal = {
      aim: 'quicker',
      dist: 'marathon',
      date: addD(wkStart(t), 7 * 17 + 6),
      days: [2, 4, 6],
      longDay: 6,
      from: 120,
      start: wkStart(t),
    };
  setDocs({}, (c) => {
    let x = c;
    if (split) x = ok(chooseSplit(x, { id: 'ppl3', weekdays: [1, 3, 5], level: 'some' }, t));
    x = ok(saveCardio(x, { ...defaultCardio(t), own: true, goal: g }, t));
    Object.assign(c, x);
  });
}
let GoalSheet: FunctionComponent;
beforeAll(async () => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/sheets/goal.tsx', import.meta.url))
  )) as { GoalSheet: FunctionComponent };
  GoalSheet = m.GoalSheet;
});
const html = (): string => renderToStaticMarkup(createElement(GoalSheet));
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ');

describe('the goal sheet with a split', () => {
  it('Gym days during this plan: four rows, nothing picked, the runs line and the full-body line', () => {
    withGoal(true);
    const h = html(),
      t = text(h);
    expect(t).toContain('Gym days during this plan');
    expect(t).toContain('Runs: Tue hard, Thu easy, Sat long.');
    for (const r of ['1 day', '2 days', '3 days', 'Keep my split (3 days)']) expect(t).toContain(r);
    const group = h.slice(h.indexOf('aria-label="Gym days during this plan"'));
    expect((group.match(/aria-checked="true"/g) ?? []).length).toBe(0);
    expect(t).toContain(
      'With 1 or 2 days the plan uses full-body workouts. Push, pull, legs is offered back when the plan ends.',
    );
  });
  it('the preview asks to line up the gym’s easier weeks, nothing picked', () => {
    withGoal(true);
    const h = html(),
      t = text(h);
    expect(t).toContain('Line up your gym easier weeks with the plan’s?');
    expect(t).toMatch(/Gym easier weeks would fall in weeks? [\d, and]+, the same as the runs\./);
    const q = h.slice(h.indexOf('aria-label="Line up your gym easier weeks with the plan’s?"'));
    expect(q.slice(0, 600)).not.toContain('aria-checked="true"');
  });
  it('without a split, neither', () => {
    withGoal(false);
    const t = text(html());
    expect(t).not.toContain('Gym days during this plan');
    expect(t).not.toContain('Line up your gym');
  });
});
