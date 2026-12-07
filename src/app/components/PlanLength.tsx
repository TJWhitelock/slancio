// How long the plan runs: a few common lengths, or until the exam when there is one. Used in set-up and in Settings.
import type { ReactNode } from 'react';
import { fmtD, today, wkStart } from '../../shared/model/dates.ts';
import { planEndFrom, weeksUntil } from '../lib/setup.ts';
import { RadioGrid } from './ui.tsx';

export const LENGTHS = [8, 12, 16, 26, 52] as const;

export function PlanLength({
  weeks,
  start,
  exam,
  onPick,
}: {
  weeks: number;
  start: string;
  exam: string;
  onPick: (w: number) => void;
}): ReactNode {
  const from = wkStart(start || today()),
    ex = exam ? weeksUntil(from, exam) : null;
  const items = [
    ...(ex ? [{ v: ex, l: `Until the exam (${ex} weeks)` }] : []),
    ...LENGTHS.filter((w) => w !== ex).map((w) => ({ v: w, l: `${w} weeks` })),
  ];
  // A length set some other way (an older plan, say) still shows as chosen.
  if (!items.some((x) => x.v === weeks)) items.push({ v: weeks, l: `${weeks} weeks` });
  return (
    <div className="f">
      <span aria-hidden="true">How long is your plan?</span>
      <RadioGrid items={items} value={weeks} onPick={onPick} label="How long is your plan?" cols={2} />
      <small>
        Ends {fmtD(planEndFrom(start, weeks))}.{ex && ex !== weeks ? ` Your exam is now ${ex} weeks away.` : ''}
      </small>
    </div>
  );
}
