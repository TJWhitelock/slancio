// Race plans 6b, F1: a marathon plan's long run to 210 minutes, for new goals only (owner Q2, Recommended: plans
// already running keep 195), capped at about 32 km at the person's own logged pace when the logs allow ("Long run
// 3 h 10 min (about 32 km)"). Made-up data only.
import { describe, expect, it } from 'vitest';
import type { CardioLog } from '../../src/shared/model/types.ts';
import { type CardioPlan, defaultCardio, runPace, weekPlan } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { aboutKm, buildGoal, type Goal, goalTop, marathonTop } from '../../src/shared/model/goalplan.ts';
import { weekWords } from '../../src/app/lib/cardiowords.ts';
import { MON } from '../fixtures.ts';

const M: Goal = { dist: 'marathon', days: [2, 4, 6], longDay: 6, from: 120, start: MON };

describe('the marathon’s long run', () => {
  it('a new plan aims for 210 minutes; one made before keeps 195', () => {
    expect(buildGoal({ ...M, top: 210 }).reach).toBe(210);
    expect(buildGoal(M).reach).toBe(195);
  });
  it('210, or about 32 km at the logged pace when that comes first, to 5 minutes', () => {
    expect(marathonTop(null)).toBe(210);
    expect(marathonTop(7)).toBe(210);
    expect(marathonTop(6)).toBe(190);
    expect(marathonTop(6.2)).toBe(195);
  });
  it('only a goal being made gets it: changing a marathon plan keeps what it had', () => {
    expect(goalTop(undefined, 'marathon', null, MON)).toBe(210);
    expect(goalTop(undefined, 'marathon', 6, MON)).toBe(190);
    expect(goalTop({ dist: 'half' }, 'marathon', null, MON)).toBe(210);
    expect(goalTop({ dist: 'marathon' }, 'marathon', 6, MON)).toBeUndefined();
    expect(goalTop({ dist: 'marathon', top: 200 }, 'marathon', null, MON)).toBe(200);
    expect(goalTop(undefined, 'half', 6, MON)).toBeUndefined();
  });
  it('the pace from runs logged with a time and a distance, once they add up to 5 km; never a race', () => {
    const logs: Record<string, CardioLog[]> = {
      [addD(MON, -2)]: [{ id: 'g2', act: 'run', mins: 36, km: 6 }],
      [addD(MON, -4)]: [{ id: 'race', act: 'run', mins: 50, km: 10 }],
      [addD(MON, -5)]: [{ id: 'g6', act: 'run', mins: 20, km: 2 }],
      [addD(MON, -6)]: [{ id: 'c1', act: 'cycle', mins: 60, km: 25 }],
    };
    expect(runPace(MON, (d) => logs[d])).toBe(6);
    expect(runPace(MON, (d) => (d === addD(MON, -5) ? logs[d] : undefined))).toBeNull();
  });
  it('“about 32 km” beside the long run only when 32 km came first', () => {
    const g: Goal = { ...M, top: 190 },
      peak = buildGoal(g).weeks.find((w) => w.long === 190);
    expect(aboutKm(g, 190)).toBe(32);
    expect(aboutKm({ ...M, top: 210 }, 210)).toBeNull();
    expect(aboutKm(g, 180)).toBeNull();
    expect(peak && weekWords(peak, g)).toBe('Long run 3 h 10 min (about 32 km)');
    expect(peak && weekWords(peak)).toBe('Long run 3 h 10 min');
    const plan: CardioPlan = { ...defaultCardio(MON), own: true, goal: g };
    const long = weekPlan({ plan, date: peak?.monday ?? MON }).sessions.find((s) => s.type === 'long');
    expect(long?.desc).toBe('190 min (about 32 km), chatty pace');
  });
});
