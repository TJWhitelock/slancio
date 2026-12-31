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
import { workDay } from '../../src/app/lib/planner.ts';
import * as wk from '../../src/app/lib/workplan.ts';
import { addD, wkStart } from '../../src/shared/model/dates.ts';
import {
  blankOnOff,
  cleanWork,
  newRota,
  type OnOff,
  onDay,
  type Rota,
  rotaShift,
  setDay,
  type Shift,
  type ShiftType,
  withOn,
  withoutType,
  withType,
  type WorkHours,
  type WorkWeek,
  workOn,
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
/** G2: days on and off from today, with its shifts and each day on's shift (by its place in `types`). */
const onoff = (on: number, off: number, types: ShiftType[], days: number[], from = TODAY): OnOff => ({
  kind: 'onoff',
  from,
  on,
  off,
  types,
  days,
});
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
    expect(blankOnOff()).toEqual({ kind: 'onoff', from: '', on: 0, off: 0, types: [], days: [] });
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
    // G2: no shifts yet, only the names to add one by.
    expect(h).toContain('Add a shift');
    expect(h).not.toContain('Each day on');
    expect(h).not.toContain('09:00');
    expect(h).not.toContain('17:30');
    expect(h).toContain('First day on');
    expect(h).not.toContain('The next two weeks');
    // Half answered: still no next two weeks.
    expect(html(rota({ ...blankOnOff(), on: 4, off: 4, from: TODAY }))).not.toContain('The next two weeks');
  });
  it('a complete rota shows its next two weeks, and a saved rota loads exactly as saved', () => {
    const saved = rota({
      kind: 'onoff',
      from: TODAY,
      on: 2,
      off: 3,
      types: [{ name: 'Night', ...NIGHT }],
      days: [0, 0],
    });
    const h = html(saved);
    expect(shownFor(h, 'Days on')).toBe('2');
    expect(shownFor(h, 'Days off')).toBe('3');
    expect(h).toContain('19:00');
    expect(h).toContain('07:00');
    expect(h).toContain('The next two weeks');
    expect((h.match(/<li class="on">/g) ?? []).length).toBe(6); // 2 on, 3 off, over 14 days: days 0-1, 5-6, 10-11
  });
  it('Save says what is still missing, in the order the page asks it', () => {
    expect(workProblem(rota(blankOnOff()))).toBe('Choose your first day on, days on, days off and shifts.');
    expect(workProblem(rota({ ...blankOnOff(), from: TODAY, on: 4 }))).toBe('Choose your days off and shifts.');
    expect(
      workProblem(rota({ ...blankOnOff(), from: TODAY, on: 4, off: 4, types: [{ name: 'Night', s: '19:00', e: '' }] })),
    ).toBe('Give each shift a start and an end.');
    expect(workProblem(rota(onoff(4, 4, [{ name: 'Night', ...NIGHT }], [0, 0, 0, 0])))).toBeNull();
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
      problem: 'Choose your days on, days off and shifts.',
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
    expect(F.weekGaps(d).map((g) => g.problem)).toEqual(['Choose your first day on, days on, days off and shifts.']);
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
    expect(o).toMatchObject({ ok: false, problem: 'Choose your first day on, days on, days off and shifts.' });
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
        rota: onoff(4, 4, [{ name: 'Night', ...NIGHT }], [0, 0, 0, 0]),
      }),
    ).toBeNull();
  });
});

/* ----- G2 (Tom, 30 Dec): named shifts on a rota of days on and off ----- */
const DAY: ShiftType = { name: 'Day', s: '07:00', e: '19:00' },
  NIGHTS: ShiftType = { name: 'Night', s: '19:00', e: '07:00' };
/** Two days, two nights, four off, from today. */
const DDNN = onoff(4, 4, [DAY, NIGHTS], [0, 0, 1, 1]);
const cleanRota = (r: unknown): Rota | undefined =>
  cleanWork({ v: 1, mode: 'rota', week: EMPTY, rota: r })?.rota ?? undefined;

describe('G2: what a rota of named shifts stores', () => {
  it('two days, two nights, four off is kept as given', () => {
    expect(cleanRota(DDNN)).toEqual(DDNN);
    // Names are trimmed.
    expect(cleanRota({ ...DDNN, types: [{ ...DAY, name: ' Day ' }, NIGHTS] })).toEqual(DDNN);
  });
  it('anything that is not a whole answer drops the rota (and so the hours)', () => {
    const bad: unknown[] = [
      { ...DDNN, days: [0, 0, 1] }, // not a shift for each day on
      { ...DDNN, days: [0, 0, 1, 2] }, // no third shift
      { ...DDNN, days: [0, 0, 1, -1] }, // a day on not chosen yet
      { ...DDNN, days: [0, 0, 1, 0.5] },
      { ...DDNN, types: [], days: [] }, // no shifts
      { ...DDNN, types: [DAY, NIGHTS, { ...DAY, name: 'A' }, { ...DAY, name: 'B' }, { ...DAY, name: 'C' }] }, // five
      { ...DDNN, types: [{ ...DAY, name: '' }, NIGHTS] },
      { ...DDNN, types: [{ ...DAY, name: '   ' }, NIGHTS] },
      { ...DDNN, types: [DAY, { ...NIGHTS, name: 'day' }] }, // the same name in another case
      { ...DDNN, types: [{ ...DAY, name: 'x'.repeat(21) }, NIGHTS] },
      { ...DDNN, types: [{ ...DAY, e: '07:00' }, NIGHTS] }, // starts and ends at the same time
      { ...DDNN, types: [{ ...DAY, s: '' }, NIGHTS] },
      { kind: 'onoff', from: TODAY, on: 4, off: 4, shift: NIGHT }, // the old one-shift shape (beta rule: not read)
    ];
    for (const r of bad) expect(cleanRota(r), JSON.stringify(r)).toBeUndefined();
    // A rota pattern without its rota is no hours at all, not the week left from before.
    expect(
      cleanWork({
        v: 1,
        mode: 'rota',
        week: MONFRI,
        rota: { kind: 'onoff', from: TODAY, on: 4, off: 4, shift: NIGHT },
      }),
    ).toBeNull();
    // Four shifts, a 20-letter name: fine.
    const four = [
      DAY,
      NIGHTS,
      { name: 'Early', s: '06:00', e: '14:00' },
      { name: 'x'.repeat(20), s: '14:00', e: '22:00' },
    ];
    expect(cleanRota({ ...DDNN, types: four, days: [0, 1, 2, 3] })?.kind).toBe('onoff');
  });
  it('each day of the cycle has its own shift, counted by date, before the first day on too', () => {
    const got = Array.from({ length: 16 }, (_, i) => rotaShift(DDNN, addD(TODAY, i)));
    expect(got).toEqual([
      ...[DAY, DAY, NIGHTS, NIGHTS].map(({ s, e }) => ({ s, e })),
      null,
      null,
      null,
      null,
      ...[DAY, DAY, NIGHTS, NIGHTS].map(({ s, e }) => ({ s, e })),
      null,
      null,
      null,
      null,
    ]);
    expect(rotaShift(DDNN, addD(TODAY, -1))).toBeNull(); // the last day off before it
    expect(rotaShift(DDNN, addD(TODAY, -5))).toEqual({ s: '19:00', e: '07:00' }); // the night before those
    expect(rotaShift(DDNN, addD(TODAY, -8))).toEqual({ s: '07:00', e: '19:00' });
    expect(onDay(DDNN, addD(TODAY, 3))).toBe(true);
    expect(onDay(DDNN, addD(TODAY, 4))).toBe(false);
  });
  it('a day’s work has the shift’s name; a one-off change on the day has none', () => {
    const w = rota(DDNN);
    expect(workOn(w, addD(TODAY, 2))).toMatchObject({ shift: { s: '19:00', e: '07:00' }, name: 'Night' });
    expect(workOn(w, addD(TODAY, 4))).toMatchObject({ shift: null, name: null });
    const once = { ...w, once: { [TODAY]: { k: 'shift' as const, s: '10:00', e: '16:00' } } };
    expect(workOn(once, TODAY)).toMatchObject({
      shift: { s: '10:00', e: '16:00' },
      usual: { s: '07:00', e: '19:00' },
      name: null,
    });
    // The other patterns have no names.
    expect(workOn({ v: 1, mode: 'same', week: MONFRI }, TODAY).name).toBeNull();
  });
});

describe('G2: Save says what is missing or wrong, in the order the page asks it', () => {
  const p = (r: Rota): string | null => workProblem(rota(r));
  it('the shifts’ times, then their names, then each day on, then shifts that run into each other', () => {
    expect(p(onoff(4, 4, [{ name: 'Day', s: '', e: '' }], [0, 0, 0, 0]))).toBe('Give each shift a start and an end.');
    expect(p(onoff(4, 4, [{ ...DAY, e: '07:00' }], [0, 0, 0, 0]))).toBe(
      'A shift can’t start and end at the same time.',
    );
    expect(p(onoff(4, 4, [DAY, { ...NIGHTS, name: '' }], [0, 0, 1, 1]))).toBe('Give each shift its own name.');
    expect(p(onoff(4, 4, [DAY, { ...NIGHTS, name: ' DAY' }], [0, 0, 1, 1]))).toBe('Give each shift its own name.');
    expect(p(onoff(4, 4, [DAY, NIGHTS], [0, 0, 1, -1]))).toBe('Choose a shift for each day on.');
    expect(p(onoff(4, 4, [DAY, NIGHTS], [0, 0, 1]))).toBe('Choose a shift for each day on.');
    // A night shift ending at 07:00 runs into a day shift starting at 06:00 the next day.
    expect(p(onoff(4, 4, [{ ...DAY, s: '06:00' }, NIGHTS], [1, 0, 0, 0]))).toBe(
      'Your Night shift runs into the next day’s Day shift.',
    );
    // Night ending as Day starts, or Day then Night: fine.
    expect(p(onoff(4, 4, [DAY, NIGHTS], [1, 0, 0, 0]))).toBeNull();
    expect(p(DDNN)).toBeNull();
    // The last day on runs into a day off, never the next day on.
    expect(p(onoff(4, 1, [DAY, NIGHTS], [0, 0, 1, 1]))).toBeNull();
  });
  it('Settings saves a whole rota, and the shifts’ names show in the next two weeks', () => {
    useDocs();
    const r = wk.saveWork(cfg(), rota(DDNN), TODAY);
    if (!r.ok) throw new Error(r.problem);
    commit(r);
    // Plan week and its sheet read the day's shift with its name.
    expect(workDay(addD(TODAY, 2))).toMatchObject({ shift: { s: '19:00', e: '07:00' }, name: 'Night' });
    expect(workDay(addD(TODAY, 4))).toMatchObject({ shift: null, name: null });
    const h = html(rota(DDNN));
    expect(h).toMatch(/<li class="on"><span>[^<]*<\/span><span class="num"><b>Day<\/b> 07:00–19:00/);
    expect(h).toMatch(/<li class="on"><span>[^<]*<\/span><span class="num"><b>Night<\/b> 19:00–07:00/);
  });
});

describe('G2: the editor’s steps (pure)', () => {
  it('more days on keeps the shifts chosen and leaves the new days unset; fewer drops the last', () => {
    expect(withOn(DDNN, 6)).toMatchObject({ on: 6, days: [0, 0, 1, 1, -1, -1] });
    expect(withOn(DDNN, 3)).toMatchObject({ on: 3, days: [0, 0, 1] });
  });
  it('with one shift, every day on is that shift (the only answer); a second shift asks each day again', () => {
    const one = withType(withOn(blankOnOff(), 3), { name: 'Day', s: '', e: '' });
    expect(one.days).toEqual([0, 0, 0]);
    expect(withOn(one, 5).days).toEqual([0, 0, 0, 0, 0]);
    const two = withType(one, { name: 'Night', s: '', e: '' });
    expect(two.types.map((t) => t.name)).toEqual(['Day', 'Night']);
    expect(two.days).toEqual([-1, -1, -1]);
    expect(setDay(two, 2, 1).days).toEqual([-1, -1, 1]);
  });
  it('taking a shift away leaves its days unset and keeps the others pointing at theirs', () => {
    const three = onoff(4, 4, [DAY, NIGHTS, { name: 'Late', s: '14:00', e: '22:00' }], [0, 2, 1, 2]);
    expect(withoutType(three, 1)).toMatchObject({ types: [DAY, { name: 'Late' }], days: [0, 1, -1, 1] });
    // Down to one: every day on is that one.
    expect(withoutType(DDNN, 0)).toMatchObject({ types: [NIGHTS], days: [0, 0, 0, 0] });
    // None left: nothing chosen.
    expect(withoutType(onoff(2, 2, [DAY], [0, 0]), 0)).toMatchObject({ types: [], days: [-1, -1] });
  });
});

describe('G2: the editor', () => {
  it('shifts as rows with their times ("ends next day" past midnight), and only the names not used yet to add', () => {
    const h = html(rota(DDNN));
    expect(h).toContain('Shifts');
    expect(h).toMatch(/aria-expanded="false"[^>]*>.*?Day.*?07:00–19:00/);
    expect(h).toContain('ends next day');
    const add = h.slice(h.indexOf('chips shadd'));
    const offered = [...add.slice(0, add.indexOf('</div>')).matchAll(/<\/svg>([^<]+)<\/button>/g)].map((m) => m[1]);
    expect(offered).toEqual(['Early', 'Late', 'Other']);
    expect(h).not.toContain('Long day');
    // No more than four.
    const four = onoff(
      4,
      4,
      [DAY, NIGHTS, { name: 'Early', s: '06:00', e: '14:00' }, { name: 'Late', s: '14:00', e: '22:00' }],
      [0, 1, 2, 3],
    );
    expect(html(rota(four))).not.toContain('Add a shift');
  });
  it('a shift added has no times until they are given', () => {
    const h = html(rota(onoff(4, 4, [{ name: 'Day', s: '', e: '' }], [0, 0, 0, 0])));
    expect(h).toMatch(/Day<\/span><\/span><span class="val[^"]*">Not set/);
  });
  it('each day on, in order, with two shifts or more; one shift is every day on, with no step', () => {
    const h = html(rota(DDNN));
    expect(h).toContain('Each day on, in order');
    for (const n of ['1st day on', '2nd day on', '3rd day on', '4th day on']) expect(h).toContain(`aria-label="${n}"`);
    const third = h.slice(h.indexOf('aria-label="3rd day on"'));
    expect(third).toMatch(/aria-checked="false"[^>]*>Day<.*?aria-checked="true"[^>]*>Night</);
    // A day not chosen yet has nothing checked.
    const unset = html(rota(onoff(2, 2, [DAY, NIGHTS], [0, -1])));
    const second = unset.slice(
      unset.indexOf('aria-label="2nd day on"'),
      unset.indexOf('aria-label="2nd day on"') + 600,
    );
    expect(second).not.toContain('aria-checked="true"');
    const one = html(rota(onoff(4, 4, [DAY], [0, 0, 0, 0])));
    expect(one).not.toContain('Each day on, in order');
    expect(one).toContain('Every day on: Day');
  });
  it('the whole cycle at a glance once it is complete', () => {
    const h = html(rota(DDNN));
    expect(h).toContain('Your rota, 8 days');
    expect(h).toContain('aria-label="Your rota: Day, Day, Night, Night, then 4 days off"');
    expect(html(rota(onoff(4, 4, [DAY, NIGHTS], [0, 0, 1, -1])))).not.toContain('Your rota,');
  });
});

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

describe('G2 review (31 Dec)', () => {
  const noBlocks = (c: Cfg): void => {
    for (let d = 0; d < 7; d++) c.schedule[d] = (c.schedule[d] ?? []).filter((b) => b.label !== 'Work');
  };
  it('Your week answered No with no hours and no Work blocks writes no hours at all', () => {
    useDocs({}, noBlocks);
    expect(cfg().settings.work).toBeUndefined();
    expect(F.saveArea('planner', { ...F.weekDraft(), wake: '07:00', bed: '23:00', works: false })).toBeNull();
    expect(cfg().settings.work).toBeUndefined();
  });
  it('stored hours the same each week with no working day open on Choose, and Save still asks for a pattern', () => {
    useDocs({}, noBlocks);
    // A one-off day on a plan with no pattern stores "the same each week, no days" under it.
    const r = wk.setWorkDay(cfg(), addD(TODAY, 1), { k: 'leave' }, TODAY);
    if (!r.ok) throw new Error(r.problem);
    commit(r);
    expect(cleanWork(cfg().settings.work)?.mode).toBe('same');
    const w = wk.workNow(cfg());
    expect(w.mode).toBeUndefined();
    expect(w.once).toEqual({ [addD(TODAY, 1)]: { k: 'leave' } });
    expect(html(w)).toContain('Choose');
    expect(html(w)).not.toContain('Which days?');
    expect(wk.saveWork(cfg(), w, TODAY)).toMatchObject({ ok: false, problem: 'Choose your work pattern.' });
    // A week with working days stays answered.
    commit(wk.saveWork(cfg(), { v: 1, mode: 'same', week: MONFRI }, TODAY) as never);
    expect(wk.workNow(cfg()).mode).toBe('same');
  });
  it('the day sheet’s Usual hours names the rota’s shift, on a day with a one-off change too', async () => {
    useDocs({}, noBlocks);
    const DDNN2: Rota = {
      kind: 'onoff',
      from: TODAY,
      on: 4,
      off: 4,
      types: [
        { name: 'Day', s: '07:00', e: '19:00' },
        { name: 'Night', s: '19:00', e: '07:00' },
      ],
      days: [0, 0, 1, 1],
    };
    const r = wk.saveWork(cfg(), rota(DDNN2), TODAY);
    if (!r.ok) throw new Error(r.problem);
    commit(r);
    const night = addD(TODAY, 2),
      o = wk.setWorkDay(cfg(), night, { k: 'shift', s: '20:00', e: '06:00' }, TODAY);
    if (!o.ok) throw new Error(o.problem);
    commit(o);
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/sheets/planner.tsx', import.meta.url))
    )) as { WorkDaySheet: FunctionComponent<{ d: string }> };
    const h = renderToStaticMarkup(createElement(m.WorkDaySheet, { d: night }));
    expect(h).toContain('Usual hours');
    expect(h).toContain('Night 19:00–07:00');
  });
});
