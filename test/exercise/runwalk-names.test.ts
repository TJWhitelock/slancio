// F4, L2 (fine-comb audit, 30 Dec): a new runner's run/walk session is "Run/walk" wherever it is shown (Your week,
// Your first week, Today, the Cardio plan, History), never "Easy run", and its minutes say the walks are in them.
// Made-up people only; the clock is pinned to Monday 28 December.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { activityOn } from '../../src/app/lib/activity.ts';
import { ownTitle, totalsLines } from '../../src/app/lib/cardiowords.ts';
import { cardioPlannedOn } from '../../src/app/lib/exercise.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { weekRows } from '../../src/app/lib/lastlook.ts';
import { splitDay, timeline } from '../../src/app/lib/today.ts';
import * as A from '../../src/app/lib/actions.ts';
import { cardioCsv } from '../../src/app/lib/csv.ts';
import { cfg, putDay, readDay } from '../../src/app/lib/docs.ts';
import { type CardioPlan, defaultCardio, sessionName, totalsBy, weekPlan } from '../../src/shared/model/cardio.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { runExp } from '../runexp.ts';

const MON = '2026-12-28';
const run = (o: Partial<FirstRun> = {}): FirstRun => ({
  first: 'Eve',
  last: 'Lund',
  handle: '',
  sex: 'female',
  born: '1994-07',
  areas: { exercise: true, study: false, diet: false, planner: false },
  pic: null,
  ...o,
});
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
/** Cardio only: running, "A minute or two" (run/walk stage 1), three a week, starting at 07:00. */
const newRunner = (o: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  // General fitness on Your cardio goal (1 Jan).
  cardioGoal: { ...F.NO_GOAL_DRAFT, aim: 'fitness' },
  cardio: 'yes',
  cardioActs: ['run'],
  cardioExp: { run: runExp('1') },
  cardioPer: 3,
  cardioTime: '07:00',
  liftAvail: [0, 1, 2, 3, 4, 5, 6],
  cardioAvail: [0, 1, 2, 3, 4, 5, 6],
  cardioSet: 'no',
  ...o,
});
const plan = (stage: number, perWeek = 3): CardioPlan => ({
  ...defaultCardio(MON),
  perWeek,
  runAns: '1',
  rw: { stage, since: MON },
});

beforeEach(() => {
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  });
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${MON}T06:00:00Z`));
});
afterEach(() => {
  F._resetFlowForTest();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('L2: the run/walk session by its own name', () => {
  it('sessionName says Run/walk for a run/walk session (the walking stage stays Brisk walk)', () => {
    for (const s of weekPlan({ plan: plan(1), date: MON }).sessions) {
      expect(sessionName(s)).toBe('Run/walk');
      expect(ownTitle(s)).toBe('Run/walk');
    }
    for (const s of weekPlan({ plan: plan(0, 2), date: MON }).sessions) expect(sessionName(s)).toBe('Brisk walk');
    expect(sessionName({ act: 'run', type: 'easy' })).toBe('Easy run');
  });
  it('the Cardio plan’s This week: Run/walk, its minutes with the walks said', () => {
    const w = weekPlan({ plan: plan(1), date: MON });
    expect(w.sessions.map((s) => s.mins)).toEqual([32, 32, 32]);
    expect(totalsLines(totalsBy(w.sessions))).toEqual(['Run/walk · 1 h 36 min, walks included']);
    // An ordinary run beside it keeps its own line.
    expect(
      totalsLines(totalsBy([...w.sessions, { act: 'run', km: 0, mins: 30 }, { act: 'cycle', km: 0, mins: 40 }])),
    ).toEqual(['Run/walk · 1 h 36 min, walks included', 'Run · 30 min', 'Ride · 40 min']);
  });
});

describe('L2 on the screens: Your week, Your first week, Today and History agree', () => {
  async function setUp(): Promise<void> {
    loadDocs();
    F._resetFlowForTest();
    F.startQuick();
    expect(await finishFirstRun(run(), false, deps)).toBe(true);
    expect(F.exGaps('ex-cardio', newRunner())).toEqual([]);
    expect(F.saveArea('exercise', newRunner())).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio?.rw?.stage).toBe(1);
  }
  /** The first day of the coming week with a run/walk session. */
  const firstRunDay = (): string => {
    for (let i = 0; i < 7; i++) if (cardioPlannedOn(addD(MON, i)).some((s) => s.rw)) return addD(MON, i);
    throw new Error('no run/walk day');
  };
  it('Your week says Run/walk with its minutes, walks included, as Your first week does (set-up audit M1)', () => {
    loadDocs();
    F._resetFlowForTest();
    const lines = F.previewWeek(newRunner(), MON).days.flatMap((d) => d.items.map((x) => x.line));
    expect(lines.filter((l) => l.startsWith('Run/walk'))).toHaveLength(3);
    // With the Cardio start time (item 5, 31 Dec: Your week says each day's time).
    expect(lines).toContain('Run/walk · 32 min, walks included · 07:00');
  });
  it('Your first week: Run/walk, 32 min with the walks said; never Easy run', async () => {
    await setUp();
    const d = firstRunDay(),
      rows = weekRows(d);
    expect(rows.map((r) => r.label)).toContain('Run/walk · 32 min, walks included');
    expect(rows.map((r) => r.label).join()).not.toContain('Easy run');
  });
  it('Today: the row is Run/walk, its line the length as Your week says it, then the stage (walkthrough M1)', async () => {
    await setUp();
    const d = firstRunDay(),
      day = splitDay(timeline(d)),
      row = [...day.schedule, ...day.anytime].find((x) => x.k === 'cardio');
    expect(row && 'label' in row ? row.label : '').toBe('Run/walk');
    // "Run/walk · 32 min, walks included" on Your week and Your first week; Today the same, the stage after it.
    expect(row && row.k === 'cardio' ? row.session?.desc : '').toBe(
      '32 min, walks included · Stage 1: run 1 min, walk 2 min, 8 times',
    );
  });
  it('History: a run/walk ticked off is Run/walk', async () => {
    await setUp();
    const d = firstRunDay();
    vi.setSystemTime(new Date(`${d}T09:00:00Z`));
    const s = cardioPlannedOn(d).find((x) => x.rw);
    expect(s).toBeTruthy();
    if (!s) return;
    expect(A.logCardio(d, { id: s.id, act: s.act, type: s.type }, { mins: 32, km: null, at: null })).toBe(true);
    expect(activityOn(d, d).find((x) => x.kind === 'cardio')?.title).toBe('Run/walk');
  });
  it('the Cardio spreadsheet: the walking stage logged is Brisk walk, as History says it (G1 review)', async () => {
    loadDocs();
    F._resetFlowForTest();
    F.startQuick();
    expect(await finishFirstRun(run(), false, deps)).toBe(true);
    expect(F.saveArea('exercise', newRunner({ cardioExp: { run: runExp('walk') } }))).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio?.rw?.stage).toBe(0);
    let d = '';
    for (let i = 0; i < 7 && !d; i++) if (cardioPlannedOn(addD(MON, i)).some((x) => x.walkStage)) d = addD(MON, i);
    const s = cardioPlannedOn(d).find((x) => x.walkStage);
    expect(s).toBeTruthy();
    if (!s) return;
    vi.setSystemTime(new Date(`${d}T09:00:00Z`));
    expect(A.logCardio(d, { id: s.id, act: s.act, type: s.type }, { mins: 30, km: null, at: null })).toBe(true);
    const title = activityOn(d, d).find((x) => x.kind === 'cardio')?.title;
    expect(title).toBe('Brisk walk');
    expect(cardioCsv().split('\r\n')).toContain(`${d},Brisk walk,30,,,`);
  });
  it('the Cardio spreadsheet: a run/walk logged is Run/walk, as History says it (G1); a run logged as such stays Run', async () => {
    await setUp();
    const d = firstRunDay();
    vi.setSystemTime(new Date(`${d}T09:00:00Z`));
    const s = cardioPlannedOn(d).find((x) => x.rw);
    expect(s).toBeTruthy();
    if (!s) return;
    expect(A.logCardio(d, { id: s.id, act: s.act, type: s.type }, { mins: 32, km: null, at: null })).toBe(true);
    const other = addD(d, -1);
    putDay(other, { ...readDay(other), cardio: [{ id: 'free1', act: 'run', mins: 20 }] });
    const rows = cardioCsv().split('\r\n');
    expect(rows).toContain(`${other},Run,20,,,`);
    expect(rows).toContain(`${d},Run/walk,32,,,`);
    expect(activityOn(d, d).find((x) => x.kind === 'cardio')?.title).toBe('Run/walk');
  });
});
