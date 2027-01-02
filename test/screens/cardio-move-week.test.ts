// O5 (30 Dec, Tom's partner): her spin class is usually on Friday, but which day it is can change with work and the
// class's timetable. The cardio sheet (from Today, the Exercise tab and Plan week) has "Move… just this week": a day
// from today to Sunday, a day with a session shown but not offered, a rule broken said but not refused. After a move
// the sheet says "Back to Friday". Today, Plan week, the Exercise tab's week, the Cardio page's This week and Your week
// all have it on the new day that week only; ticking it there counts as the planned one, and days gone by stay as they
// were. Made-up data only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import * as exCh from '../../src/app/lib/changes/exercise.ts';
import { judgeFor } from '../../src/app/lib/changes/dated.ts';
import { cfg, putPlan } from '../../src/app/lib/docs.ts';
import {
  cardioDone,
  cardioPlannedOn,
  cardioWeekOf,
  exercisePlan,
  exerciseJudge,
  longestFor,
  moveOffer,
} from '../../src/app/lib/exercise.ts';
import * as F from '../../src/app/lib/flow.ts';
import { placeDay } from '../../src/app/lib/planner.ts';
import { timeline } from '../../src/app/lib/today.ts';
import { closeSheet, setUi } from '../../src/app/lib/ui.ts';
import { buildIcs } from '../../src/app/lib/ics.ts';
import { ownTitle } from '../../src/app/lib/cardiowords.ts';
import { cardioCardsNow, exerciseOn, legsDays } from '../../src/app/lib/exercise.ts';
import { templateOn } from '../../src/app/lib/history.ts';
import {
  type CardioPlan,
  type CardioSession,
  cleanCardio,
  defaultCardio,
  sessionName,
  toOwn,
} from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { MON, useDocs } from '../fixtures.ts';
import { runExp } from '../runexp.ts';

const W = addD(MON, 28), // a Monday
  TUE = addD(W, 1),
  WED = addD(W, 2),
  THU = addD(W, 3),
  FRI = addD(W, 4);
const SPIN: CardioSession = { id: 'c1', day: 5, act: 'class', type: 'easy', cls: 'spin', at: '18:30', mins: 45 },
  INTS: CardioSession = { id: 'c2', day: 3, act: 'run', type: 'intervals' };
type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
beforeAll(async () => {
  const load = async (file: string, name: string): Promise<void> => {
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
    )) as Record<string, Screen>;
    S[name] = m[name] as Screen;
  };
  await load('components/sheets/cardio.tsx', 'CardioLogSheet');
  await load('components/sheets/planner.tsx', 'PlanAtSheet');
  await load('views/train/Cardio.tsx', 'CardioTicks');
  await load('views/Today.tsx', 'Today');
});
const html = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(S[name] as Screen, props));
const at = (d: string, hhmm = '08:00'): void => {
  vi.setSystemTime(new Date(`${d}T${hhmm}:00`));
  setUi({ date: d, tab: 'today' });
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at(TUE);
});
afterEach(() => {
  closeSheet();
  F._resetFlowForTest();
  vi.useRealTimers();
});
/** Her own week (spin on Fridays at 18:30, intervals on Wednesdays), or the plan given, from the fixture's Monday. */
const planWith = (p: Partial<CardioPlan> = {}): void => {
  useDocs();
  const r = saveCardio(
    cfg(),
    { ...defaultCardio(MON), own: true, acts: ['class', 'run'], fixed: [SPIN, INTS], perWeek: 2, ...p },
    MON,
  );
  if (!r.ok) throw new Error(r.problem);
  putPlan(r.cfg);
};
const ids = (d: string): string[] => cardioPlannedOn(d).map((s) => s.id);

describe('the sheet: Move… just this week', () => {
  it('on a set session or class, today or later, not ticked off', () => {
    planWith();
    expect(html('CardioLogSheet', { d: FRI, id: 'c1' })).toContain('Move… just this week');
    expect(html('CardioLogSheet', { d: WED, id: 'c2' })).toContain('Move… just this week');
    expect(html('CardioLogSheet', { d: FRI, id: 'c1' })).not.toContain('Back to');
    // A day gone by, or one ticked off: no move.
    expect(html('CardioLogSheet', { d: addD(FRI, -7), id: 'c1' })).not.toContain('Move…');
    at(FRI, '19:30');
    exCh.tickCardio(FRI, { id: 'c1', act: 'class' });
    expect(html('CardioLogSheet', { d: FRI, id: 'c1' })).not.toContain('Move…');
  });
  it('a day to come: its row opens the sheet on Today and the Exercise tab (it is only planned there)', () => {
    planWith();
    const ticks = html('CardioTicks', { d: FRI });
    expect(ticks).toMatch(/<button[^>]*aria-haspopup="dialog"[^>]*><span class="lbl"><span class="what">Spin class/);
    setUi({ date: FRI, tab: 'today' });
    expect(html('Today')).toMatch(/<button[^>]*class="rowbtn"[^>]*>(?:(?!<\/button>).)*Spin class/);
    // A day to come with nothing to move: as before, nothing to open.
    planWith({ own: undefined, acts: ['run'], fixed: [], perWeek: 3 });
    const d = [2, 3, 4, 5, 6].map((i) => addD(W, i)).find((x) => cardioPlannedOn(x).length) ?? '';
    expect(html('CardioTicks', { d })).not.toContain('aria-haspopup');
  });
  it('not on a session the plan suggests (the plan places those itself)', () => {
    planWith({ own: undefined, acts: ['run', 'class'], fixed: [SPIN], perWeek: 4 });
    const s = cardioPlannedOn(W)
      .concat(...[1, 2, 3, 5, 6].map((i) => cardioPlannedOn(addD(W, i))))
      .find((x) => !x.fixed);
    if (!s) throw new Error('nothing suggested');
    expect(html('CardioLogSheet', { d: s.date, id: s.id })).not.toContain('Move…');
    expect(html('CardioLogSheet', { d: FRI, id: 'c1' })).toContain('Move… just this week');
  });
  it('the days: today to Sunday; Wednesday’s intervals shown, not offered; next to them said, not refused', () => {
    planWith();
    const o = moveOffer(FRI, 'c1');
    expect(o?.days.map((x) => [x.date, x.taken?.id ?? '', x.note ?? ''])).toEqual([
      [TUE, '', 'day-before'],
      [WED, 'c2', ''],
      [THU, '', 'day-after'],
      [addD(W, 5), '', ''],
      [addD(W, 6), '', ''],
    ]);
    expect(o?.back).toBeNull();
  });
});

describe('moved to Thursday: everywhere has it there this week only', () => {
  it('Today, Plan week, the week (Exercise tab, Cardio page); Your week stays usual; the sheet says Back to Friday', () => {
    planWith();
    const before = { mon: ids(W), tue: ids(TUE), last: cardioWeekOf(addD(W, -7))?.sessions };
    expect(A.moveCardioWeek(FRI, 'c1', THU)).toBe(true);
    expect(exercisePlan().plan?.cardio?.fixed.find((s) => s.id === 'c1')?.day).toBe(5);
    expect(ids(THU)).toEqual(['c1']);
    expect(ids(FRI)).toEqual([]);
    expect(cardioPlannedOn(THU)[0]?.at).toBe('18:30');
    // Today: on Thursday at its own time.
    at(THU);
    expect(timeline(THU).find((x) => x.k === 'cardio')).toMatchObject({ id: 'c1', t: '18:30' });
    // Plan week: there, with Move… and Back to Friday on its sheet.
    expect(placeDay(THU).find((p) => p.key === 'cc1')).toMatchObject({ s: '18:30' });
    const pa = html('PlanAtSheet', { d: THU, k: 'cc1' });
    expect(pa).toContain('Move… just this week');
    expect(pa).toContain('Back to Friday');
    // The cardio sheet.
    expect(html('CardioLogSheet', { d: THU, id: 'c1' })).toContain('Back to Friday');
    // The week the Exercise tab's strip and the Cardio page's This week read.
    expect(cardioWeekOf(W)?.sessions.map((s) => [s.id, s.date])).toEqual([
      ['c2', WED],
      ['c1', THU],
    ]);
    // Your week (Settings › Exercise) is set-up: the usual week, the class on Friday.
    const days = F.previewWeek(F.draftOf('exercise'), THU).days,
      line = (i: number) => days[i]?.items.map((x) => x.pill).join(' ') ?? '';
    expect(line(3)).not.toContain('Spin class');
    expect(line(4)).toContain('Spin class');
    // Next week: Friday again. The days before the move, and last week, as they were.
    expect(ids(addD(FRI, 7))).toEqual(['c1']);
    expect(ids(addD(THU, 7))).toEqual([]);
    expect({ mon: ids(W), tue: ids(TUE), last: cardioWeekOf(addD(W, -7))?.sessions }).toEqual(before);
  });
  it('a suggested week: moved to a free day there too (Your week stays usual); next week Friday', () => {
    planWith({ own: undefined, acts: ['run', 'class'], fixed: [SPIN], perWeek: 4 });
    const to = moveOffer(FRI, 'c1')?.days.find((x) => !x.taken)?.date;
    if (!to) throw new Error('no free day');
    expect(A.moveCardioWeek(FRI, 'c1', to)).toBe(true);
    expect(ids(to)).toEqual(['c1']);
    expect(ids(FRI).includes('c1')).toBe(false);
    const days = F.previewWeek(F.draftOf('exercise'), TUE).days,
      i = (new Date(`${to}T12:00:00`).getDay() + 6) % 7;
    expect(days[i]?.items.map((x) => x.pill)).not.toContain('Spin class');
    expect(days[4]?.items.map((x) => x.pill)).toContain('Spin class');
    expect(ids(addD(FRI, 7))).toContain('c1');
  });
  it('Back to Friday takes the move away', () => {
    planWith();
    A.moveCardioWeek(FRI, 'c1', THU);
    expect(A.moveCardioWeek(THU, 'c1', null)).toBe(true);
    expect(ids(FRI)).toEqual(['c1']);
    expect(ids(THU)).toEqual([]);
    expect(exercisePlan().plan?.cardio?.moved).toBeUndefined();
    expect(html('CardioLogSheet', { d: FRI, id: 'c1' })).not.toContain('Back to');
  });
  it('the plan changed later that week: the moved session stays where it was, never on Friday as well', () => {
    planWith();
    at(W);
    A.moveCardioWeek(FRI, 'c1', TUE);
    at(THU);
    const p = exercisePlan().plan?.cardio;
    if (!p) throw new Error('no plan');
    exCh.saveCardio({ ...p, fixed: p.fixed.map((s) => (s.id === 'c2' ? { ...s, mins: 40 } : s)) });
    expect(ids(TUE)).toEqual(['c1']);
    expect(ids(FRI)).toEqual([]);
    expect(ids(addD(FRI, 7))).toEqual(['c1']);
  });
  it('a moved session on a day gone by: no Move…, no Back to Friday (it stays as it was)', () => {
    planWith();
    at(W);
    A.moveCardioWeek(FRI, 'c1', TUE);
    at(WED);
    expect(moveOffer(TUE, 'c1')).toBeNull();
    expect(html('CardioLogSheet', { d: TUE, id: 'c1' })).not.toContain('Back to');
    expect(A.moveCardioWeek(TUE, 'c1', null)).toBe(false);
    expect(ids(TUE)).toEqual(['c1']);
    expect(ids(FRI)).toEqual([]);
  });
  it('ticked off, or a goal plan’s run: nothing to move', () => {
    planWith();
    at(FRI, '19:30');
    exCh.tickCardio(FRI, { id: 'c1', act: 'class' });
    expect(A.moveCardioWeek(FRI, 'c1', addD(W, 5))).toBe(false);
    planWith({
      fixed: [SPIN],
      goal: { dist: 'half', date: addD(MON, 7 * 12 + 6), days: [2, 4, 6], longDay: 6, from: 60, start: MON },
    });
    at(TUE);
    const run = cardioPlannedOn(THU).find((s) => s.act === 'run');
    expect(run?.fixed).toBe(true);
    expect(moveOffer(THU, run?.id ?? '')).toBeNull();
    expect(moveOffer(FRI, 'c1')).not.toBeNull();
  });
  it('no move to a day gone by, or out of its week', () => {
    planWith();
    expect(A.moveCardioWeek(FRI, 'c1', W)).toBe(false);
    expect(A.moveCardioWeek(FRI, 'c1', addD(FRI, 3))).toBe(false);
    expect(ids(FRI)).toEqual(['c1']);
  });
  it('ticked on Thursday it is the planned one; the frozen week keeps it on Thursday', () => {
    planWith();
    A.moveCardioWeek(FRI, 'c1', THU);
    at(THU, '20:00');
    exCh.tickCardio(THU, { id: 'c1', act: 'class' });
    expect(cardioDone(THU, 'c1')).toBe(true);
    expect(timeline(THU).filter((x) => x.k === 'cardio')).toMatchObject([
      { id: 'c1', done: true, label: 'Spin class' },
    ]);
    // What the history's ledger freezes for the days, and the week read later on.
    const judge = exerciseJudge(cfg(), longestFor);
    expect(judge(THU).cardio.map((f) => f[0])).toEqual(['c1']);
    expect(judge(FRI).cardio).toEqual([]);
    at(addD(W, 15));
    expect(cardioWeekOf(W)?.sessions.map((s) => [s.id, s.date])).toEqual([
      ['c2', WED],
      ['c1', THU],
    ]);
    expect(ids(addD(FRI, 7))).toEqual(['c1']);
  });
});

describe('review fixes', () => {
  const suggestedPlan = { own: undefined, acts: ['run', 'class'], fixed: [SPIN], perWeek: 4 } as Partial<CardioPlan>;
  const spins = (): string[] =>
    (cardioWeekOf(W)?.sessions ?? []).filter((s) => s.act === 'class').map((s) => `${s.id}:${s.date}`);
  it('Add to Calendar: the weekly event is the usual Friday; this week’s Thursday is a one-off, Friday left out', () => {
    planWith();
    A.moveCardioWeek(FRI, 'c1', THU);
    const t = buildIcs(cfg(), TUE, addD(TUE, 27), new Date(`${TUE}T08:00:00Z`)),
      ev = t.split('BEGIN:VEVENT').slice(1),
      weekly = ev.filter((e) => e.includes('UID:cardio-c1-') && e.includes('RRULE'));
    expect(weekly).toHaveLength(1);
    expect(weekly[0]).toContain('UID:cardio-c1-5@slancio');
    expect(weekly[0]).toContain(`DTSTART:${FRI.replace(/-/g, '')}T183000`);
    expect(weekly[0]).toContain(`EXDATE:${FRI.replace(/-/g, '')}T183000`);
    const once = ev.filter((e) => e.includes(`UID:cardio-c1-${THU}@slancio`));
    expect(once).toHaveLength(1);
    expect(once[0]).toContain(`DTSTART:${THU.replace(/-/g, '')}T183000`);
    expect(once[0]).not.toContain('RRULE');
    expect(t).not.toContain('UID:cardio-c1-4@');
  });
  it('Make your own week later that week: the class moved to Tuesday is never on Friday as well', () => {
    planWith(suggestedPlan);
    at(W);
    A.moveCardioWeek(FRI, 'c1', TUE);
    at(THU);
    const p = exercisePlan().plan?.cardio;
    if (!p) throw new Error('no plan');
    const own = toOwn({ plan: p, date: THU, legs: legsDays(exercisePlan().plan), longest: longestFor(THU) });
    exCh.saveCardio({ ...own, from: p.from, cadence: p.cadence });
    expect(spins()).toEqual([`c1:${TUE}`]);
    expect(cardioPlannedOn(FRI).some((s) => s.act === 'class')).toBe(false);
    expect(cardioPlannedOn(addD(FRI, 7)).some((s) => s.act === 'class')).toBe(true);
  });
  it('a session ticked today stays as it was when a move re-plans the week', () => {
    planWith(suggestedPlan);
    at(WED, '19:00');
    const mine = cardioPlannedOn(WED)[0];
    if (!mine) throw new Error('nothing today');
    exCh.tickCardio(WED, { id: mine.id, act: mine.act, type: mine.type });
    const week = (cardioWeekOf(W)?.sessions ?? []).filter((s) => s.date >= WED && s.id !== 'c1').map((s) => s.id);
    expect(A.moveCardioWeek(FRI, 'c1', addD(W, 5))).toBe(true);
    expect(cardioPlannedOn(WED)).toEqual([mine]);
    expect(mine.type).toBe('easy');
    expect(cardioPlannedOn(addD(W, 5)).map((s) => s.id)).toEqual(['c1']);
    // Nothing else of the week lost to the re-plan but what was on Saturday.
    expect((cardioWeekOf(W)?.sessions ?? []).filter((s) => s.date >= WED).length).toBeGreaterThanOrEqual(week.length);
    // Saved from today, as every change is: never a history entry dated after today.
    const h = (cfg() as { history?: { changes: { on: string }[] } }).history?.changes ?? [];
    expect(h.filter((c) => c.on > WED)).toEqual([]);
    // And what the days read stays the same tomorrow and when the week is frozen.
    expect(
      judgeFor(WED)
        .exercise?.(WED)
        .cardio.map((f) => [f[0], f[2]]),
    ).toEqual([[mine.id, 'easy']]);
    at(THU);
    expect(cardioPlannedOn(WED)).toEqual([mine]);
  });
  it('on a Monday too: a session ticked that morning stays as it was when a move re-plans the week', () => {
    planWith({ ...suggestedPlan, perWeek: 6 });
    at(addD(W, 7), '19:00');
    const mon = addD(W, 7),
      mine = cardioPlannedOn(mon)[0];
    if (!mine) throw new Error('nothing on Monday');
    exCh.tickCardio(mon, { id: mine.id, act: mine.act, type: mine.type });
    const to = moveOffer(addD(FRI, 7), 'c1')?.days.find((x) => !x.taken)?.date;
    if (!to) throw new Error('no free day');
    expect(A.moveCardioWeek(addD(FRI, 7), 'c1', to)).toBe(true);
    expect(cardioPlannedOn(mon)).toEqual([mine]);
    expect(cardioPlannedOn(to).map((s) => s.id)).toEqual(['c1']);
  });
  it('after a move with a session ticked today, other changes that day apply today (none dated tomorrow)', () => {
    planWith(suggestedPlan);
    at(WED, '19:00');
    const mine = cardioPlannedOn(WED)[0];
    if (!mine) throw new Error('nothing today');
    exCh.tickCardio(WED, { id: mine.id, act: mine.act, type: mine.type });
    A.moveCardioWeek(FRI, 'c1', addD(W, 5));
    const p = exercisePlan().plan?.cardio;
    if (!p) throw new Error('no plan');
    exCh.saveCardio({ ...p, perWeek: 6 });
    expect(exerciseOn(cfg(), WED)?.cardio?.perWeek).toBe(6);
    const b = templateOn(cfg(), WED)[0];
    if (!b) throw new Error('no block');
    expect(A.saveBlock(3, b.id, { label: 'Fixture Wednesday', s: b.s, e: b.e, kind: b.kind })).toBe(true);
    expect(templateOn(cfg(), WED).map((x) => x.label)).toContain('Fixture Wednesday');
    const h = (cfg() as { history?: { changes: { on: string }[] } }).history?.changes ?? [];
    expect(h.filter((c) => c.on > WED)).toEqual([]);
    // The ticked session is still as it was.
    expect(cardioPlannedOn(WED)).toEqual([mine]);
  });
  it('a day with a session ticked today: the list starts tomorrow', () => {
    planWith();
    at(WED, '19:00');
    exCh.tickCardio(WED, { id: 'c2', act: 'run', type: 'intervals' });
    expect(moveOffer(FRI, 'c1')?.days.map((x) => x.date)).toEqual([THU, addD(W, 5), addD(W, 6)]);
  });
  it('notes are about set sessions, goal runs and legs, never a suggested session (the plan moves those)', () => {
    planWith(suggestedPlan);
    const o = moveOffer(FRI, 'c1');
    for (const m of o?.days ?? []) if (m.next) expect(m.next.fixed, m.date).toBe(true);
    const sugg = (cardioWeekOf(W)?.sessions ?? []).filter((s) => !s.fixed && s.key && s.date >= TUE);
    expect(sugg.length).toBeGreaterThan(0);
  });
  it('only this week: no Move… on a later week', () => {
    planWith();
    expect(moveOffer(addD(FRI, 7), 'c1')).toBeNull();
    expect(A.moveCardioWeek(addD(FRI, 7), 'c1', addD(THU, 7))).toBe(false);
  });
  it('every day offered taken: no Move…', () => {
    planWith({
      fixed: [
        SPIN,
        INTS,
        { id: 'c3', day: 4, act: 'run', type: 'easy' },
        { id: 'c4', day: 6, act: 'run', type: 'easy' },
      ],
      extra: [{ id: 'e1', act: 'other', name: 'Football', type: 'easy', days: [0] }],
      perWeek: 4,
    });
    at(WED);
    expect(html('CardioLogSheet', { d: FRI, id: 'c1' })).not.toContain('Move…');
    // Nor does its row on a day to come open a sheet for it.
    expect(html('CardioTicks', { d: FRI })).not.toContain('aria-haspopup');
  });
  it('no “plan changed this week” card for the day just chosen', () => {
    planWith();
    // Today is Thursday, the day after Wednesday's intervals (planned before the change).
    at(THU);
    A.moveCardioWeek(FRI, 'c1', THU);
    expect(cardioCardsNow(THU).filter((c) => c.id.startsWith('cardio:week:'))).toEqual([]);
  });
  it('set-up: saved unchanged keeps the move; the moved session removed and another added in its place drops it', () => {
    planWith();
    A.moveCardioWeek(FRI, 'c1', THU);
    const all = { liftAvail: [0, 1, 2, 3, 4, 5, 6], cardioAvail: [0, 1, 2, 3, 4, 5, 6], gym: false };
    expect(F.saveArea('exercise', { ...F.draftOf('exercise'), ...all })).toBeNull();
    expect(exercisePlan().plan?.cardio?.moved).toEqual([`${W}:c1:4`]);
    F._resetFlowForTest();
    const d = { ...F.draftOf('exercise'), ...all },
      yoga: CardioSession = { id: 'c1', day: 6, act: 'class', type: 'easy', cls: 'yoga' };
    expect(F.saveArea('exercise', { ...d, cardioList: [INTS, yoga] })).toBeNull();
    expect(exercisePlan().plan?.cardio?.moved).toBeUndefined();
    expect(ids(THU)).toEqual([]);
    expect(cardioPlannedOn(addD(W, 5)).map((s) => s.cls)).toEqual(['yoga']);
  });
});

describe('the day kept as it was is decided when the change is saved, never by a tick after it', () => {
  const suggested = {
    own: undefined,
    acts: ['run', 'class'],
    fixed: [SPIN],
    perWeek: 4,
    easyMins: 20,
  } as Partial<CardioPlan>;
  const week = () => (cardioWeekOf(W)?.sessions ?? []).map((s) => [s.id, s.date, s.type, s.mins ?? 0]);
  const tickAll = (d: string): void => {
    for (const s of cardioPlannedOn(d)) exCh.tickCardio(d, { id: s.id, act: s.act, type: s.type });
  };
  it('easy runs made longer at 07:00, ticked at 20:00: the day keeps the new length, the week stays as changed', () => {
    planWith(suggested);
    at(WED, '07:00');
    const before = cardioPlannedOn(WED),
      p = exercisePlan().plan?.cardio;
    if (!p) throw new Error('no plan');
    exCh.saveCardio({ ...p, easyMins: 35 });
    const after = week(),
      today = cardioPlannedOn(WED);
    // The change is today's (an easier week: a quarter less than 35).
    expect(today[0]?.mins).toBeGreaterThan(before[0]?.mins ?? 0);
    at(WED, '20:00');
    tickAll(WED);
    expect(cardioPlannedOn(WED)).toEqual(today);
    expect(week()).toEqual(after);
    at(THU);
    expect(week()).toEqual(after);
  });
  it('spin moved at 07:00, today’s session ticked at 20:00: nothing flips back, nothing jumps to another day', () => {
    planWith(suggested);
    at(WED, '07:00');
    expect(A.moveCardioWeek(FRI, 'c1', addD(W, 5))).toBe(true);
    const after = week();
    at(WED, '20:00');
    tickAll(WED);
    expect(week()).toEqual(after);
  });
  it('a late tick on an earlier day the plan changed on: that day and the rest of the week stay as they were', () => {
    planWith(suggested);
    at(WED, '07:00');
    const p = exercisePlan().plan?.cardio;
    if (!p) throw new Error('no plan');
    exCh.saveCardio({ ...p, easyMins: 35 });
    at(FRI, '09:00');
    const after = week();
    expect(cardioPlannedOn(WED).length).toBeGreaterThan(0);
    tickAll(WED);
    expect(week()).toEqual(after);
  });
  it('a day kept as it was reads the plan its sessions came from: the title as a suggested week names it', () => {
    planWith(suggested);
    at(WED, '19:00');
    tickAll(WED);
    const mine = cardioPlannedOn(WED)[0],
      p = exercisePlan().plan?.cardio;
    if (!mine || !p) throw new Error('no session');
    // A suggested easy run with no distance is named by its kind ("Easy run"); your own week's by what it is.
    const asSuggested = sessionName(mine),
      asOwn = ownTitle(mine);
    expect(asOwn).not.toBe(asSuggested);
    const own = toOwn({ plan: p, date: WED, legs: legsDays(exercisePlan().plan), longest: longestFor(WED) });
    exCh.saveCardio({ ...own, from: p.from, cadence: p.cadence });
    expect(exercisePlan().plan?.cardio?.own).toBe(true);
    expect(cardioPlannedOn(WED)).toEqual([mine]);
    const sheet = html('CardioLogSheet', { d: WED, id: mine.id });
    expect(sheet).toContain(`>${asSuggested}<`);
    expect(sheet).not.toContain(`>${asOwn}<`);
  });
  it('the day kept is stored with the change: a real date and the sessions it had; junk goes', () => {
    planWith(suggested);
    at(WED, '19:00');
    tickAll(WED);
    const today = cardioPlannedOn(WED);
    A.moveCardioWeek(FRI, 'c1', addD(W, 5));
    const keep = exercisePlan().plan?.cardio?.keep;
    expect(keep?.d).toBe(WED);
    expect(keep?.s.length).toBe(today.length);
    expect(cleanCardio({ ...defaultCardio(MON), keep: { d: 'nope', s: [] } })?.keep).toBeUndefined();
    expect(cleanCardio({ ...defaultCardio(MON), keep: { d: WED, s: [['bad']] } })?.keep).toEqual({ d: WED, s: [] });
    // A later plan carrying it (saved another way) starts on its own day: Wednesday's kept day is never Thursday's.
    at(THU);
    const thu = cardioPlannedOn(THU),
      carried = exercisePlan().plan?.cardio;
    if (!carried) throw new Error('no plan');
    const r = saveCardio(cfg(), { ...carried, perWeek: 5 }, THU);
    if (!r.ok) throw new Error(r.problem);
    putPlan(r.cfg);
    expect(exercisePlan().plan?.cardio?.keep?.d).toBe(WED);
    expect(cardioPlannedOn(THU).map((x) => x.id)).not.toEqual(today.map((x) => x.id));
    expect(cardioPlannedOn(THU).length + thu.length).toBeGreaterThan(0);
    // A change saved with nothing ticked that day keeps nothing.
    const p = exercisePlan().plan?.cardio;
    if (!p) throw new Error('no plan');
    exCh.saveCardio({ ...p, easyMins: 25 });
    expect(exercisePlan().plan?.cardio?.keep).toBeUndefined();
  });
});

describe('every change saved on a day with a session ticked keeps that day: gym days, splits, cards, set-up', () => {
  const suggested = {
    own: undefined,
    acts: ['run', 'class'],
    fixed: [SPIN],
    perWeek: 4,
    easyMins: 20,
  } as Partial<CardioPlan>;
  // Runs five times a week (two hard, a long one and a recovery one), in a build week.
  const runs = {
    own: undefined,
    acts: ['run'],
    fixed: [],
    perWeek: 5,
    easyMins: 20,
    runAns: '30',
    runLevel: 'lots',
    runFrom: MON,
    longDay: 6,
  } as Partial<CardioPlan>;
  /** A two-day split on Monday and Thursday, then the sessions of a day midweek (`d`, or the build week's first from
   *  Tuesday that has one) ticked at 19:00. */
  const ticked = (
    p: Partial<CardioPlan> = runs,
    at0?: string,
  ): { d: string; today: ReturnType<typeof cardioPlannedOn> } => {
    planWith(p);
    at(MON);
    expect(exCh.chooseSplit({ id: 'fb2', weekdays: [1, 4] }, MON).ok).toBe(true);
    const d = at0 ?? [8, 9, 10, 11, 12].map((i) => addD(W, i)).find((x) => cardioPlannedOn(x).length) ?? '';
    at(d, '19:00');
    const today = cardioPlannedOn(d);
    for (const s of today) exCh.tickCardio(d, { id: s.id, act: s.act, type: s.type });
    expect(today.length).toBeGreaterThan(0);
    return { d, today };
  };
  it.each([
    [2, 5],
    [3, 6],
    [0, 3],
    [2, 3],
    [3, 5],
    [1, 3],
  ])('the gym days changed to %i and %i: today stays as it was', (a, b) => {
    const { d, today } = ticked();
    expect(exCh.setGymDays([a, b]).ok).toBe(true);
    expect(cardioPlannedOn(d)).toEqual(today);
  });
  it('another split, or none: today stays as it was', () => {
    let t = ticked();
    expect(exCh.chooseSplit({ id: 'ul4', weekdays: [2, 3, 5, 6] }).ok).toBe(true);
    expect(cardioPlannedOn(t.d)).toEqual(t.today);
    t = ticked();
    expect(exCh.clearSplit().ok).toBe(true);
    expect(cardioPlannedOn(t.d)).toEqual(t.today);
  });
  it('set-up saved with only the gym days changed: today stays as it was', () => {
    const t = ticked(),
      // The days it uses as the days you could lift and do cardio (G5: a plan saved before keeps none), then Your
      // week's Swap, as set-up changes the days: Monday with Tuesday, Thursday with Friday.
      p = exercisePlan().plan,
      used = [...new Set([...(p?.split?.weekdays ?? []), ...(p?.cardio?.days ?? [])])].sort((a, b) => a - b),
      draft = F.swapDays(
        F.swapDays(
          {
            ...F.draftOf('exercise'),
            // Design B (1 Jan): a plan made here without the experience answers asks them again (beta: no old answers).
            cardioExp: { run: runExp('30', '1y') },
            liftMins: 60,
            liftAvail: used,
            cardioAvail: used,
          },
          1,
          2,
        ),
        4,
        5,
      );
    expect(F.saveArea('exercise', draft)).toBeNull();
    expect(exercisePlan().plan?.split?.weekdays).toEqual([2, 5]);
    expect(cardioPlannedOn(t.d)).toEqual(t.today);
  });
  it('a card accepted after a tick (a hard set session moved for every week): today stays as it was', () => {
    const { today } = ticked(
      {
        ...suggested,
        fixed: [
          { id: 'c2', day: 3, act: 'run', type: 'intervals' },
          { id: 'c3', day: 4, act: 'run', type: 'long', mins: 60 },
        ],
      },
      WED,
    );
    const card = cardioCardsNow(WED).find((c) => c.id === 'cardio:back-to-back:c2');
    if (!card) throw new Error('no card');
    expect(A.acceptCard(card)).toBe(true);
    expect(exercisePlan().plan?.cardio?.fixed.find((s) => s.id === 'c2')?.day).not.toBe(3);
    expect(cardioPlannedOn(WED)).toEqual(today);
  });
  it('a card accepted after a tick (a kept session made shorter this easier week): today stays as it was', () => {
    planWith({
      fixed: [{ id: 'c1', day: 3, act: 'run', type: 'easy', km: 10, keep: true }],
      acts: ['run'],
      perWeek: 1,
    });
    at(WED, '19:00');
    const today = cardioPlannedOn(WED);
    exCh.tickCardio(WED, { id: 'c1', act: 'run', type: 'easy' });
    const card = cardioCardsNow(WED).find((c) => c.id === `cardio:shorter:${W}:c1`);
    if (!card) throw new Error('no card');
    expect(A.acceptCard(card)).toBe(true);
    expect(exercisePlan().plan?.cardio?.shorter).toEqual([`${W}:c1`]);
    expect(cardioPlannedOn(WED)).toEqual(today);
    expect(today[0]?.km).toBe(10);
  });
});

describe('combined with days before the plan’s start (O7): nothing to move on them, and none offered', () => {
  const startOn = (d: string): void => putPlan({ ...cfg(), settings: { ...cfg().settings, start: d } });
  it('a session on a day before the start has no Move…; the days before it are not offered; a move there is refused', () => {
    planWith();
    startOn(THU);
    expect(moveOffer(WED, 'c2')).toBeNull();
    expect(html('CardioLogSheet', { d: WED, id: 'c2' })).not.toContain('Move…');
    expect(moveOffer(FRI, 'c1')?.days.map((x) => x.date)).toEqual([THU, addD(W, 5), addD(W, 6)]);
    expect(html('CardioLogSheet', { d: FRI, id: 'c1' })).toContain('Move… just this week');
    expect(A.moveCardioWeek(FRI, 'c1', TUE)).toBe(false);
    expect(ids(FRI)).toEqual(['c1']);
  });
});
