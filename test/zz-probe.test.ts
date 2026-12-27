import { it, vi } from 'vitest';
import { writeFileSync } from 'node:fs';
import * as F from '../src/app/lib/flow.ts';
import { useDocs } from './fixtures.ts';
it('probe', () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-28T12:00:00Z'));
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
    clear: () => {},
    key: () => null,
    length: 0,
  });
  useDocs();
  const out: string[] = [];
  const sets = [6, 0, 5, 1];
  for (let mask = 1; mask < 128; mask++) {
    const avail = [0, 1, 2, 3, 4, 5, 6].filter((x) => mask & (1 << x));
    for (const lifts of [2, 3, 4])
      for (const sd of sets)
        for (const long of [0, 6] as const) {
          const d: F.ExDraft = {
            ...F.exDraft(),
            gym: true,
            place: 'gym',
            level: 'some',
            aim: 'general',
            liftMins: 45,
            gymTime: '',
            avail,
            lifts,
            cardio: 'yes',
            cardioActs: ['cycle'],
            cardioPer: 2,
            cardioMins: 30,
            cardioLong: long,
            cardioSet: 'yes',
            cardioExtra: [{ id: 'e1', act: 'other', name: 'Football', days: [sd], type: 'tempo' }],
          };
          const f = F.fillExercise(d);
          out.push(
            `${avail.join('')} ${lifts} ${sd} ${long}: ${(f.gymDays ?? []).join('')} | ${(f.cardioDays ?? []).join('')}`,
          );
        }
  }
  writeFileSync(process.env.OUT ?? '/tmp/yw/probe/a.txt', out.join('\n'));
});
