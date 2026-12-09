// How long the plan runs: a few common lengths, or until the exam when there is one. Rows with a check in Settings'
// Plan sheet (review: no single-choice chips); a field that opens them in a sheet on set-up's page.
import type { ReactNode } from 'react';
import { fmtD, today, wkStart } from '../../shared/model/dates.ts';
import { planEndFrom, weeksUntil } from '../lib/setup.ts';
import { ChoiceRows, RowBtn } from './ui.tsx';
import { ChoiceField } from './pickers.tsx';
import { words } from '../lib/words.ts';

export const LENGTHS = [8, 12, 16, 26, 52] as const;

interface Props {
  weeks: number;
  start: string;
  exam: string;
  onPick: (w: number) => void;
}
/** The lengths on offer, and how many weeks away the exam is (null without one). */
function lengths({ weeks, start, exam }: Props): { items: { v: number; l: string }[]; ex: number | null } {
  const from = wkStart(start || today()),
    ex = exam ? weeksUntil(from, exam) : null;
  const items = [
    ...(ex ? [{ v: ex, l: `Until the exam (${ex} weeks)` }] : []),
    ...LENGTHS.filter((w) => w !== ex).map((w) => ({ v: w, l: `${w} weeks` })),
  ];
  // A length set some other way (an older plan, say) still shows as chosen.
  if (!items.some((x) => x.v === weeks)) items.push({ v: weeks, l: `${weeks} weeks` });
  return { items, ex };
}

/** On set-up's page: a field showing the length, opening the choices in a sheet. */
export function PlanLengthField(p: Props): ReactNode {
  const { items } = lengths(p);
  return (
    <>
      <ChoiceField
        label="Plan length"
        value={String(p.weeks)}
        items={items.map((x) => ({ v: String(x.v), l: x.l }))}
        onChange={(v) => p.onPick(Number(v))}
      />
      <small className="num">Ends {fmtD(planEndFrom(p.start, p.weeks))}.</small>
    </>
  );
}

export function PlanLength(p: Props): ReactNode {
  const { weeks, start } = p,
    onPick = p.onPick,
    { items, ex } = lengths(p);
  return (
    <div className="f">
      <span aria-hidden="true">Plan length</span>
      <ChoiceRows label="Plan length" className="group">
        {items.map((x) => (
          <RowBtn key={x.v} title={x.l} checked={x.v === weeks} onClick={() => onPick(x.v)} />
        ))}
      </ChoiceRows>
      <small>
        Ends {fmtD(planEndFrom(start, weeks))}.
        {ex && ex !== weeks ? ` Your exam is now ${words(ex)} ${ex === 1 ? 'week' : 'weeks'} away.` : ''}
      </small>
    </div>
  );
}
