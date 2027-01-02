// Set-up audit, 1 Jan (batch A), W11: a fixed club swim on Thursday at 19:00, Hard, no length, became "Tempo swim ·
// 35 min" with "20 min steady but hard, short phrases only". A set session is the person's own: it keeps its name, gets
// no prescription and no length it wasn't given. Made-up plans only.
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import * as A from '../../src/app/lib/actions.ts';
import { placeDay } from '../../src/app/lib/planner.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import {
  type CardioPlan,
  cleanFrozen,
  cleanSession,
  defaultCardio,
  freezeSession,
  sessionName,
  thawSession,
  weekPlan,
} from '../../src/shared/model/cardio.ts';

const MON = '2027-01-11';
const plan = (fixed: CardioPlan['fixed']): CardioPlan => ({
  ...defaultCardio(MON),
  acts: ['swim'],
  perWeek: 3,
  fixed,
});

describe('W11: a set session is the person’s own', () => {
  it('"Club swim", Thursday 19:00, hard, no length: its name, no length, no prescription', () => {
    const w = weekPlan({
      plan: plan([{ id: 'c1', day: 4, act: 'swim', type: 'tempo', at: '19:00', name: 'Club swim' }]),
      date: MON,
    });
    const s = w.sessions.find((x) => x.id === 'c1');
    expect(s && sessionName(s)).toBe('Club swim');
    expect(s?.mins).toBeUndefined();
    expect(s?.desc ?? '').not.toMatch(/steady but hard|short phrases/);
    expect(s?.hard).toBe(true);
  });
  it('with a length given, that length and nothing more', () => {
    const w = weekPlan({ plan: plan([{ id: 'c1', day: 4, act: 'swim', type: 'tempo', mins: 60 }]), date: MON });
    expect(w.sessions.find((x) => x.id === 'c1')?.mins).toBe(60);
  });
  it('an easy one with no length gets none made up', () => {
    const w = weekPlan({ plan: plan([{ id: 'c1', day: 2, act: 'run', type: 'easy' }]), date: MON });
    expect(w.sessions.find((x) => x.id === 'c1')?.mins).toBeUndefined();
  });
  it('the name is kept when the plan is saved (made safe, 40 letters at most)', () => {
    expect(cleanSession({ id: 'c1', day: 4, act: 'swim', type: 'tempo', name: '  Club swim ' })?.name).toBe(
      'Club swim',
    );
    expect(cleanSession({ id: 'c1', day: 4, act: 'swim', type: 'tempo', name: 'x'.repeat(60) })?.name).toHaveLength(40);
  });
  it('with no name given (walkthrough W11, the path batch A’s test missed): its activity, "Swim", never "Tempo swim"', () => {
    const w = weekPlan({ plan: plan([{ id: 'c1', day: 4, act: 'swim', type: 'tempo', at: '19:00' }]), date: MON });
    const s = w.sessions.find((x) => x.id === 'c1');
    expect(s && sessionName(s)).toBe('Swim');
    // The plan's own sessions keep their kind's name.
    expect(sessionName({ act: 'swim', type: 'tempo' })).toBe('Tempo swim');
  });
  it('as the plan keeps it (no "fixed" flag: Settings’ rows, Your first week’s Times), "Swim" too (review W11)', () => {
    expect(sessionName({ id: 'c1', act: 'swim', type: 'tempo' })).toBe('Swim');
    expect(sessionName({ id: 's4', act: 'swim', type: 'tempo' })).toBe('Tempo swim');
  });
  it('"Tempo" picked by name on the Cardio plan’s sheet keeps it, on Today and in the frozen history (re-check nit)', async () => {
    expect(sessionName({ id: 'c1', act: 'run', type: 'tempo', picked: true })).toBe('Tempo run');
    expect(cleanSession({ id: 'c1', day: 2, act: 'run', type: 'tempo', picked: true })?.picked).toBe(true);
    const w = weekPlan({ plan: plan([{ id: 'c1', day: 2, act: 'run', type: 'tempo', picked: true }]), date: MON });
    const s = w.sessions.find((x) => x.id === 'c1');
    expect(s && sessionName(s)).toBe('Tempo run');
    expect(s && sessionName(thawSession(freezeSession(s), s.date))).toBe('Tempo run');
    expect(cleanFrozen(s && freezeSession(s))).not.toBeNull();
  });
  it('Settings › Exercise and Your first week’s Times row say "Swim", never "Tempo swim" (review W11)', async () => {
    vi.setSystemTime(new Date('2027-01-11T08:00:00'));
    loadDocs({}, (c) => {
      for (let k = 0; k < 7; k++) c.schedule[k] = [];
      c.settings.start = MON;
      c.settings.track.train = true;
    });
    expect(A.saveCardioPlan(plan([{ id: 'c1', day: 4, act: 'swim', type: 'tempo', at: '19:00' }]), 'Saved')).toBe(true);
    const { ExerciseSettings } = (await import(
      /* @vite-ignore */ new URL('../../src/app/views/settings/areas.tsx', import.meta.url).pathname
    )) as { ExerciseSettings: FunctionComponent };
    const h = renderToStaticMarkup(createElement(ExerciseSettings)).replace(/<[^>]+>/g, ' ');
    expect(h).toContain('Swim Thu');
    expect(h).not.toContain('Tempo swim');
    expect(F.setTimesNow()).toEqual(['swim Thu 19:00']);
  });
  it('on Today: 19:00 alone, no end it wasn’t given (walkthrough W11)', async () => {
    vi.setSystemTime(new Date('2027-01-11T08:00:00'));
    loadDocs({}, (c) => {
      for (let k = 0; k < 7; k++) c.schedule[k] = [];
      c.settings.start = MON;
      c.settings.track.train = true;
    });
    expect(A.saveCardioPlan(plan([{ id: 'c1', day: 4, act: 'swim', type: 'tempo', at: '19:00' }]), 'Saved')).toBe(true);
    const swim = placeDay('2027-01-14').find((p) => p.key === 'cc1');
    expect(swim).toEqual(expect.objectContaining({ label: 'Swim', s: '19:00', e: '' }));
  });
});
