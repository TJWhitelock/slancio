// H6 (fine-comb, 30 Dec): work hours start empty until answered. A rota of days on and off opens with no days on or
// off, no first day and no shift times, and "The next two weeks" stays away until it is complete; Save says what is
// missing. The same goes for a working day's hours in the other patterns (no 09:00–17:30 nobody entered). A rota saved
// before loads exactly as saved. Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import * as F from '../../src/app/lib/flow.ts';
import { setUpPlanner } from '../../src/app/lib/changes/setup.ts';
import { commit } from '../../src/app/lib/changes/dated.ts';
import { plannerFrom } from '../../src/app/lib/setup.ts';
import * as wk from '../../src/app/lib/workplan.ts';
import { addD, wkStart } from '../../src/shared/model/dates.ts';
import {
  blankOnOff,
  cleanWork,
  newRota,
  type Rota,
  type Shift,
  type WorkHours,
  type WorkWeek,
  workProblem,
} from '../../src/shared/model/work.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const TODAY = addD(MON, 21); // Mon 7 Dec 2026
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T18:30:00`));
});
afterAll(() => vi.useRealTimers());

type EditorProps = { w: WorkHours; set: (w: WorkHours) => void; idp: string; next?: boolean };
type DaysProps = { week: WorkWeek; onChange: (w: WorkWeek) => void; label: string; idp: string };
let WorkEditor: FunctionComponent<EditorProps>,
  DaysHours: FunctionComponent<DaysProps>,
  commonShift: (w: WorkWeek) => Shift;
beforeAll(async () => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/WorkEditor.tsx', import.meta.url))
  )) as { WorkEditor: typeof WorkEditor; DaysHours: typeof DaysHours; commonShift: typeof commonShift };
  WorkEditor = m.WorkEditor;
  DaysHours = m.DaysHours;
  commonShift = m.commonShift;
});

const NINE = { s: '09:00', e: '17:30' },
  NIGHT = { s: '19:00', e: '07:00' };
const EMPTY: WorkWeek = Array(7).fill(null);
const MONFRI: WorkWeek = [null, NINE, NINE, NINE, NINE, NINE, null];
const rota = (r: Rota): WorkHours => ({ v: 1, mode: 'rota', week: EMPTY, rota: r });
const html = (w: WorkHours, next = true): string =>
  renderToStaticMarkup(createElement(WorkEditor, { w, set: () => {}, idp: 't', next }));
/** The stepper's shown value for a label, from the static markup. */
const shownFor = (h: string, label: string): string | null => {
  const at = h.indexOf(`>${label}</span>`);
  if (at < 0) return null;
  const m = h.slice(at).match(/<output[^>]*>([^<]*)<\/output>/);
  return m?.[1] ?? null;
};

describe('H6: a rota of days on and off starts empty until answered', () => {
  it('a new rota of either kind has no first day; days on and off have no days, no shift and no first day', () => {
    expect(newRota('onoff')).toEqual(blankOnOff());
    expect(blankOnOff()).toEqual({ kind: 'onoff', from: '', on: 0, off: 0, shift: { s: '', e: '' } });
    // Weeks: no first day and no number of weeks.
    expect(newRota('cycle')).toEqual({ kind: 'cycle', from: '', weeks: [] });
  });
  it('opens with two labelled steppers, nothing chosen, no shift times, no first day and no next two weeks', () => {
    const h = html(rota(blankOnOff()));
    expect(shownFor(h, 'Days on')).toBe('Not set');
    expect(shownFor(h, 'Days off')).toBe('Not set');
    // No chips 1 to 14: plus and minus, the minus off until there is a number to take from.
    expect(h).not.toMatch(/role="radio"[^>]*>1<\/button>/);
    expect(h).toContain('aria-label="More, days on"');
    expect(h).toContain('aria-label="More, days off"');
    expect(h).toMatch(/aria-label="Fewer, days on" disabled=""/);
    expect(h).toContain('Shift starts');
    expect(h).not.toContain('09:00');
    expect(h).not.toContain('17:30');
    expect(h).toContain('First day on');
    expect(h).not.toContain('The next two weeks');
    // Half answered: still no next two weeks.
    expect(html(rota({ ...blankOnOff(), on: 4, off: 4, from: TODAY }))).not.toContain('The next two weeks');
  });
  it('a complete rota shows its next two weeks, and a saved rota loads exactly as saved', () => {
    const saved = rota({ kind: 'onoff', from: TODAY, on: 2, off: 3, shift: NIGHT });
    const h = html(saved);
    expect(shownFor(h, 'Days on')).toBe('2');
    expect(shownFor(h, 'Days off')).toBe('3');
    expect(h).toContain('19:00');
    expect(h).toContain('07:00');
    expect(h).toContain('The next two weeks');
    expect((h.match(/<li class="on">/g) ?? []).length).toBe(6); // 2 on, 3 off, over 14 days: days 0-1, 5-6, 10-11
  });
  it('Save says what is still missing, in the order the page asks it', () => {
    expect(workProblem(rota(blankOnOff()))).toBe('Choose your first day on, days on, days off and shift times.');
    expect(workProblem(rota({ ...blankOnOff(), from: TODAY, on: 4 }))).toBe('Choose your days off and shift times.');
    expect(workProblem(rota({ ...blankOnOff(), from: TODAY, on: 4, off: 4, shift: { s: '19:00', e: '' } }))).toBe(
      'Choose your shift times.',
    );
    expect(workProblem(rota({ kind: 'onoff', from: TODAY, on: 4, off: 4, shift: NIGHT }))).toBeNull();
    // Weeks: the start and the number of weeks are asked too.
    expect(workProblem(rota(newRota('cycle')))).toBe('Choose the day your rota starts and how many weeks it has.');
    expect(workProblem(rota({ kind: 'cycle', from: TODAY, weeks: [] }))).toBe('Choose how many weeks your rota has.');
    expect(workProblem(rota({ kind: 'cycle', from: '', weeks: [MONFRI, MONFRI] }))).toBe(
      'Choose the day your rota starts.',
    );
    // No kind yet.
    expect(workProblem({ v: 1, mode: 'rota', week: MONFRI })).toBe('Choose how your rota repeats.');
  });
  it('Settings refuses to save a rota still being answered, with the message', () => {
    useDocs();
    expect(wk.saveWork(cfg(), rota({ ...blankOnOff(), from: TODAY }), TODAY)).toMatchObject({
      ok: false,
      problem: 'Choose your days on, days off and shift times.',
    });
  });
});

describe('H6: how a rota repeats, and how many weeks, are not chosen for the person', () => {
  it('a rota with no kind yet asks only how it repeats: no first day, no weeks, no next two weeks', () => {
    const h = html({ v: 1, mode: 'rota', week: MONFRI });
    expect(h).toContain('How it repeats');
    expect(h).not.toContain('aria-checked="true"');
    expect(h).not.toContain('First day on');
    expect(h).not.toContain('Week 1 starts');
    expect(h).not.toContain('Weeks in the rota');
    expect(h).not.toContain('The next two weeks');
  });
  it('a rota of weeks with no number yet: no week chosen, no weeks to edit', () => {
    const h = html(rota(newRota('cycle')));
    expect(h).toContain('Weeks in the rota');
    expect(h).not.toContain('Week of the rota');
    expect(h).not.toContain('class="workday');
    expect(h).not.toContain('The next two weeks');
    // A saved rota of weeks loads as saved.
    const saved = html(rota({ kind: 'cycle', from: TODAY, weeks: [MONFRI, MONFRI, EMPTY] }));
    expect(saved).toContain('Week of the rota');
    expect(saved).toContain('The next two weeks');
  });
});

describe('H6: Plan week saves no day without both times', () => {
  it('a week with a working day not given its start and end is refused, as a one-off day is', () => {
    useDocs();
    expect(wk.setWorkWeek(cfg(), wkStart(TODAY), [null, { s: '', e: '' }, ...EMPTY.slice(2)], TODAY)).toMatchObject({
      ok: false,
      problem: 'Give the shift a start and an end.',
    });
    expect(
      wk.setWorkWeek(cfg(), wkStart(TODAY), [null, { s: '09:00', e: '' }, ...EMPTY.slice(2)], TODAY),
    ).toMatchObject({ ok: false, problem: 'Give the shift a start and an end.' });
    expect(wk.setWorkWeek(cfg(), wkStart(TODAY), MONFRI, TODAY).ok).toBe(true);
  });
});

describe('H6: set-up never saves a half-made rota as something else', () => {
  beforeEach(() => useDocs());
  it('Your week asks for what is missing rather than saving the week that was there before', () => {
    const d: F.WeekDraft = {
      ...F.weekDraft(),
      wake: '07:00',
      bed: '23:00',
      works: true,
      work: { v: 1, mode: 'rota', week: MONFRI, rota: blankOnOff() },
    };
    expect(F.weekGaps(d).map((g) => g.problem)).toEqual([
      'Choose your first day on, days on, days off and shift times.',
    ]);
  });
  it('the Planner’s set-up card refuses it too, even when the hours stored are the same each week', () => {
    const r = wk.saveWork(cfg(), { v: 1, mode: 'same', week: MONFRI }, TODAY);
    if (!r.ok) throw new Error(r.problem);
    commit(r);
    const o = setUpPlanner({
      ...plannerFrom(cfg().schedule),
      wake: '07:00',
      bed: '23:00',
      work: { v: 1, mode: 'rota', week: MONFRI, rota: blankOnOff() },
    });
    expect(o).toMatchObject({ ok: false, problem: 'Choose your first day on, days on, days off and shift times.' });
  });
});

describe('H6, the other patterns: a working day has no hours until they are given', () => {
  it('the first day picked has no start or end; the days after it take the hours given', () => {
    const blank: Shift = { s: '', e: '' };
    // A day picked takes the usual hours: none yet before any are given, then the ones given.
    expect(commonShift(EMPTY)).toEqual(blank);
    expect(commonShift(MONFRI)).toEqual(NINE);
    const h = renderToStaticMarkup(
      createElement(DaysHours, {
        week: [null, blank, null, null, null, null, null],
        onChange: () => {},
        label: 'x',
        idp: 'd',
      }),
    );
    expect(h).not.toContain('09:00');
    expect(h).toContain('Not set');
    expect(workProblem({ v: 1, mode: 'same', week: [null, blank, null, null, null, null, null] })).toBe(
      'Give each working day a start and an end.',
    );
    expect(
      workProblem({ v: 1, mode: 'weekly', week: [null, { s: '09:00', e: '' }, null, null, null, null, null] }),
    ).toBe('Give each working day a start and an end.');
    expect(workProblem({ v: 1, mode: 'same', week: MONFRI })).toBeNull();
    // A rota of weeks: each week's days too.
    expect(workProblem(rota({ kind: 'cycle', from: TODAY, weeks: [MONFRI, [null, blank, ...EMPTY.slice(2)]] }))).toBe(
      'Give each working day a start and an end.',
    );
    // A week left from another pattern doesn't hold up a rota.
    expect(
      workProblem({
        v: 1,
        mode: 'rota',
        week: [null, blank, null, null, null, null, null],
        rota: { kind: 'onoff', from: TODAY, on: 4, off: 4, shift: NIGHT },
      }),
    ).toBeNull();
  });
});

/* ----- G2 (Tom, 30 Dec): the Pattern ----- */
describe('G2: the Pattern is asked first and starts unanswered', () => {
  const none: WorkHours = { v: 1, week: EMPTY };
  const noWorkBlocks = (c: Cfg): void => {
    for (let d = 0; d < 7; d++) c.schedule[d] = (c.schedule[d] ?? []).filter((b) => b.label !== 'Work');
  };
  it('nothing under the Pattern until it is answered; then the days and hours come after it', () => {
    const h = html(none);
    expect(h).toContain('Pattern');
    expect(h).toContain('Choose');
    expect(h).not.toContain('Which days?');
    expect(h).not.toContain('The next two weeks');
    const same = html({ v: 1, mode: 'same', week: EMPTY });
    expect(same.indexOf('Pattern')).toBeGreaterThan(-1);
    expect(same.indexOf('Which days?')).toBeGreaterThan(same.indexOf('Pattern'));
  });
  it('Save says to choose it, in Settings and in Your week', () => {
    useDocs();
    expect(workProblem(none)).toBe('Choose your work pattern.');
    expect(wk.saveWork(cfg(), none, TODAY)).toMatchObject({ ok: false, problem: 'Choose your work pattern.' });
    const d: F.WeekDraft = { ...F.weekDraft(), wake: '07:00', bed: '23:00', works: true };
    expect(d.work.mode).toBeUndefined();
    expect(F.weekGaps(d).map((g) => g.problem)).toEqual(['Choose your work pattern.']);
  });
  it('the Planner’s set-up card, with no question about work: unanswered is no work hours, refused nothing', () => {
    useDocs({}, noWorkBlocks);
    const before = JSON.stringify(cfg().settings.work ?? null);
    const o = setUpPlanner({ ...plannerFrom(cfg().schedule), wake: '07:00', bed: '23:00', workDays: [], work: none });
    expect(o.ok).toBe(true);
    expect(JSON.stringify(cfg().settings.work ?? null)).toBe(before);
  });
  it('a one-off day with no Pattern answered yet is kept (on no work hours, not dropped as unanswered)', () => {
    useDocs({}, noWorkBlocks);
    const r = wk.setWorkDay(cfg(), addD(TODAY, 1), { k: 'shift', s: '10:00', e: '16:00' }, TODAY);
    if (!r.ok) throw new Error(r.problem);
    commit(r);
    expect(cleanWork(cfg().settings.work)?.once).toEqual({ [addD(TODAY, 1)]: { k: 'shift', s: '10:00', e: '16:00' } });
  });
  it('Your week answered No still clears hours stored before', () => {
    useDocs();
    const r = wk.saveWork(cfg(), { v: 1, mode: 'same', week: MONFRI }, TODAY);
    if (!r.ok) throw new Error(r.problem);
    commit(r);
    expect(F.saveArea('planner', { ...F.weekDraft(), wake: '07:00', bed: '23:00', works: false })).toBeNull();
    expect(wk.workNow(cfg()).week.some(Boolean)).toBe(false);
  });
  it('Your week reopened knows whether there is work from the hours, not from an unanswered Pattern', () => {
    useDocs({}, noWorkBlocks);
    F._resetFlowForTest();
    expect(wk.workNow(cfg()).mode).toBeUndefined();
    expect(F.draftOf('planner').works).toBe(false);
  });
});
