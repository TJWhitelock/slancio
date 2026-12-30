// The study file's planned times (review, 30 Dec): a ticked block's planned start and finish come from the template
// the day had (dated), not the plan as it is now; a day frozen into the ledger has no template kept, so they are left
// blank there. Made-up data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dated } from '../../src/app/lib/changes/dated.ts';
import { BOM, studyCsv } from '../../src/app/lib/csv.ts';
import { isFrozen, ledgerJudge } from '../../src/app/lib/dated.ts';
import { allDocs, cfg, save } from '../../src/app/lib/docs.ts';
import { compactHistory } from '../../src/app/lib/history.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { MON, useDocs } from '../fixtures.ts';

const HEAD = `${BOM}date,planned_start,planned_end,what,minutes,subject\r\n`;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});
const at = (d: string): void => void vi.setSystemTime(new Date(`${d}T10:00:00`));

describe('the study file’s planned times are the day’s own (review, 30 Dec)', () => {
  it('the block moved later on: the day keeps its own times; once frozen, none', () => {
    useDocs({ [MON]: { t: { s: { m: 60, k: 'study', l: 'Study' } } } });
    at(addD(MON, 10));
    dated(() => {
      const c = cfg();
      c.schedule[1] = (c.schedule[1] ?? []).map((b) => (b.id === 's' ? { ...b, s: '06:00', e: '07:00' } : b));
    });
    save('cfg');
    expect(studyCsv()).toBe(`${HEAD}${MON},19:30,21:00,Study,60,\r\n`);
    const today = addD(MON, 30);
    at(today);
    allDocs().cfg = { t: 1, data: compactHistory(cfg(), ledgerJudge(today), { from: MON, today, target: 0 }) };
    expect(isFrozen(MON)).toBe(true);
    expect(studyCsv()).toBe(`${HEAD}${MON},,,Study,60,\r\n`);
  });
});
